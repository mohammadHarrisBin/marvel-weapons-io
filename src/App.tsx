import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { EntryScreen, roomLabel } from './components/EntryScreen';
import { CheckIcon, ChevronIcon, CopyIcon, HelpIcon, SoundIcon, TrophyIcon, WeaponIcon } from './components/Icons';
import { Minimap } from './components/Minimap';
import { ArenaClient } from './game/MultiplayerGame';
import { assetProgress, ensureAssets, subscribeAssets, type AssetProgress, type GameAssets } from './game/assets';
import {
  WEAPONS,
  WEAPON_BY_ID,
  makeInitialHud,
  type ArenaHud,
  type FeedItem,
  type FlashKind,
  type PopupData,
  type WeaponId,
} from './game/types';

interface FlashState {
  kind: FlashKind;
  id: number;
}

const isTouchViewport = (): boolean =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(pointer: coarse)').matches ||
    window.innerWidth <= 820 ||
    (window.innerHeight <= 540 && window.innerWidth <= 1024));

const isWeaponId = (v: string | null): v is WeaponId => !!v && WEAPONS.some((w) => w.id === v);

const RESPAWN_TIPS = [
  'Walls stop attacks. Step behind cover.',
  'Gold bolts cut every cooldown by 2.6 s.',
  'The gauntlet hits hard up close.',
  'Hold BLOCK with the shield to cut damage by 70%.',
];

const readRoom = (): string => {
  try {
    const raw = (new URLSearchParams(window.location.search).get('room') ?? 'main')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '')
      .replace(/^-+|-+$/g, '')
      .slice(0, 12);
    return raw || 'main';
  } catch {
    return 'main';
  }
};

const readSaved = <T,>(key: string, fallback: T): T => {
  try {
    const v = window.localStorage.getItem(key);
    return (v as T | null) ?? fallback;
  } catch {
    return fallback;
  }
};

const STICK_RADIUS = 56;
const STICK_DEAD = 0.16;

/** Floating move stick: it appears where the left thumb lands. Big knob, wide dead zone, snappy response. */
function MoveStick({
  onMove,
  onUnlock,
}: {
  onMove: (x: number, y: number) => void;
  onUnlock: () => void;
}): React.ReactElement {
  const activeId = useRef<number | null>(null);
  const origin = useRef({ x: 0, y: 0 });
  const [stick, setStick] = useState<{ x: number; y: number; kx: number; ky: number } | null>(null);

  const update = (cx: number, cy: number): void => {
    let dx = cx - origin.current.x;
    let dy = cy - origin.current.y;
    const len = Math.hypot(dx, dy);
    const reach = STICK_RADIUS + 10;
    if (len > reach) {
      dx = (dx / len) * reach;
      dy = (dy / len) * reach;
    }
    setStick({ x: origin.current.x, y: origin.current.y, kx: dx, ky: dy });
    const l = len / STICK_RADIUS;
    if (l <= STICK_DEAD) {
      onMove(0, 0);
      return;
    }
    // Remap past the dead zone so small pushes start slow and the edge is full speed.
    const m = Math.min(1, ((l - STICK_DEAD) / (1 - STICK_DEAD)) * (len > reach ? 1 : 0.98));
    onMove((dx / Math.max(1e-4, Math.hypot(dx, dy))) * m, (-dy / Math.max(1e-4, Math.hypot(dx, dy))) * m);
  };

  const down = (e: ReactPointerEvent<HTMLDivElement>): void => {
    e.preventDefault();
    onUnlock();
    activeId.current = e.pointerId;
    origin.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture is optional */
    }
    update(e.clientX, e.clientY);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (activeId.current !== e.pointerId) return;
    e.preventDefault();
    update(e.clientX, e.clientY);
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (activeId.current !== e.pointerId) return;
    activeId.current = null;
    setStick(null);
    onMove(0, 0);
  };

  return (
    <>
      <div
        className="stick-zone"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onLostPointerCapture={up}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Move fighter"
      />
      {stick ? (
        <div className="stick-base live" style={{ left: stick.x, top: stick.y }} aria-hidden="true">
          <span className="stick-ring" />
          <div className="stick-knob" style={{ transform: `translate(${stick.kx}px, ${stick.ky}px)` }} />
        </div>
      ) : (
        <div className="stick-base ghost" aria-hidden="true">
          <span className="stick-ring" />
          <div className="stick-knob" />
          <span className="stick-label">MOVE</span>
        </div>
      )}
    </>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const clientRef = useRef<ArenaClient | null>(null);
  const mountedRef = useRef(true);
  const myIdRef = useRef('');
  const popupTimers = useRef<number[]>([]);
  const feedTimers = useRef<number[]>([]);
  const flashTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const copiedTimer = useRef<number | null>(null);
  const hintTimer = useRef<number | null>(null);
  const assetsRef = useRef<GameAssets | null>(null);
  const [assetState, setAssetState] = useState<AssetProgress>(assetProgress);

  const [phase, setPhase] = useState<'menu' | 'joining' | 'playing'>('menu');
  const [hud, setHud] = useState<ArenaHud | null>(null);
  const [popups, setPopups] = useState<PopupData[]>([]);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [flash, setFlash] = useState<FlashState | null>(null);
  const [touchUI, setTouchUI] = useState<boolean>(isTouchViewport);
  const [toast, setToast] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [lastDeathBy, setLastDeathBy] = useState<string | null>(null);
  const [joinError, setJoinError] = useState('');
  const [ranksOpen, setRanksOpen] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hintSeen, setHintSeen] = useState<boolean>(() => readSaved<string>('armory.hint.v7', '0') === '1');
  const [muted, setMuted] = useState<boolean>(() => readSaved<string>('armory.muted', '0') === '1');
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const [perfMode, setPerfMode] = useState<boolean>(() => readSaved<string>('armory.perf', '0') === '1');
  const perfRef = useRef(perfMode);
  perfRef.current = perfMode;

  const [room] = useState<string>(readRoom);
  const [savedName] = useState<string>(() => readSaved('armory.name', ''));
  const [savedWeapon] = useState<WeaponId>(() => {
    const w = readSaved<string | null>('armory.weapon', null);
    return isWeaponId(w) ? w : 'rings';
  });

  useEffect(() => {
    mountedRef.current = true;
    const onResize = (): void => setTouchUI(isTouchViewport());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      if (flashTimer.current) window.clearTimeout(flashTimer.current);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      if (hintTimer.current) window.clearTimeout(hintTimer.current);
      popupTimers.current.forEach((t) => window.clearTimeout(t));
      feedTimers.current.forEach((t) => window.clearTimeout(t));
      clientRef.current?.dispose();
      clientRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (hud?.alive) setLastDeathBy(null);
  }, [hud?.alive]);

  // Lazy-load the CC0 fighters and weapons while the entry screen is open.
  useEffect(() => {
    const unsub = subscribeAssets(setAssetState);
    let alive = true;
    void ensureAssets().then((a) => {
      if (alive) assetsRef.current = a;
    });
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  const dismissHint = useCallback((): void => {
    setHintSeen(true);
    try {
      window.localStorage.setItem('armory.hint.v7', '1');
    } catch {
      /* storage is optional */
    }
  }, []);

  // The first-spawn hint hides by itself after a few seconds.
  const showHint = touchUI && phase === 'playing' && !!hud?.alive && !hintSeen;
  useEffect(() => {
    if (!showHint) return;
    if (hintTimer.current) window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => {
      if (mountedRef.current) dismissHint();
    }, 9000);
    return () => {
      if (hintTimer.current) window.clearTimeout(hintTimer.current);
    };
  }, [showHint, dismissHint]);

  const showToast = useCallback((text: string): void => {
    if (!mountedRef.current) return;
    setToast(text);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      if (mountedRef.current) setToast(null);
    }, 2400);
  }, []);

  const shareUrl = useCallback((): string => {
    const activeRoom = hud?.room ?? room;
    const base = `${window.location.origin}${window.location.pathname}`;
    return activeRoom === 'main' ? base : `${base}?room=${encodeURIComponent(activeRoom)}`;
  }, [hud?.room, room]);

  const shareArena = useCallback(async (): Promise<void> => {
    const url = shareUrl();
    let done = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        done = true;
      }
    } catch {
      /* clipboard can be blocked; try the share sheet and prompt below */
    }
    if (!done) {
      try {
        if (typeof navigator.share === 'function') {
          await navigator.share({ title: 'Armory Yard', text: 'Fight me in Armory Yard.', url });
          done = true;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    if (!done) window.prompt('Copy this arena link:', url);
    setCopied(true);
    if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => {
      if (mountedRef.current) setCopied(false);
    }, 2000);
    showToast('Link copied.');
  }, [shareUrl, showToast]);

  const toggleSound = useCallback((): void => {
    setMuted((prev) => {
      const next = !prev;
      clientRef.current?.setMuted(next);
      try {
        window.localStorage.setItem('armory.muted', next ? '1' : '0');
      } catch {
        /* storage is optional */
      }
      return next;
    });
  }, []);

  const togglePerf = useCallback((): void => {
    setPerfMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('armory.perf', next ? '1' : '0');
      } catch {
        /* storage is optional */
      }
      return next;
    });
  }, []);

  const handleEnter = useCallback(
    async (name: string, weapon: WeaponId): Promise<void> => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      setJoinError('');
      setPhase('joining');
      if (clientRef.current) {
        clientRef.current.dispose();
        clientRef.current = null;
      }

      const client = new ArenaClient(canvas, {
        onHud: (h) => {
          if (!mountedRef.current) return;
          myIdRef.current = h.myId;
          setHud(h);
        },
        onPopup: (p) => {
          if (!mountedRef.current) return;
          setPopups((prev) => [...prev.slice(-12), p]);
          const timer = window.setTimeout(() => {
            if (mountedRef.current) setPopups((prev) => prev.filter((x) => x.id !== p.id));
          }, 1050);
          popupTimers.current.push(timer);
        },
        onFlash: (kind) => {
          if (!mountedRef.current) return;
          setFlash({ kind, id: performance.now() });
          if (flashTimer.current) window.clearTimeout(flashTimer.current);
          const ms = kind === 'snap' ? 900 : kind === 'death' ? 850 : kind === 'hurt' ? 320 : 500;
          flashTimer.current = window.setTimeout(() => {
            if (mountedRef.current) setFlash(null);
          }, ms);
        },
        onFeed: (item) => {
          if (!mountedRef.current) return;
          setFeed((prev) => [...prev.slice(-4), item]);
          if (item.kind === 'kill' && item.victimId && item.victimId === myIdRef.current) {
            setLastDeathBy(item.killerName ?? 'a rival');
          }
          const timer = window.setTimeout(() => {
            if (mountedRef.current) setFeed((prev) => prev.filter((f) => f.id !== item.id));
          }, 5200);
          feedTimers.current.push(timer);
        },
        onConnection: (connected) => {
          if (!mountedRef.current) return;
          setReconnecting(!connected);
          if (connected) showToast('Back in the yard.');
        },
        onToast: (text) => showToast(text),
      }, { perfMode: perfRef.current });

      clientRef.current = client;
      client.setMuted(mutedRef.current);
      client.setAssets(assetsRef.current ?? (await ensureAssets()));
      (window as unknown as { __armoryGame?: ArenaClient }).__armoryGame = client;

      try {
        await client.connect({ name, weapon, room });
      } catch (err) {
        client.dispose();
        if (clientRef.current === client) clientRef.current = null;
        if (!mountedRef.current) return;
        setPhase('menu');
        setJoinError(err instanceof Error ? err.message : 'Could not join the arena. Try again.');
        return;
      }
      if (!mountedRef.current || clientRef.current !== client) return;
      try {
        window.localStorage.setItem('armory.name', name);
        window.localStorage.setItem('armory.weapon', weapon);
      } catch {
        /* storage is optional */
      }
      setPopups([]);
      setFeed([]);
      setFlash(null);
      setLastDeathBy(null);
      setReconnecting(false);
      setHelpOpen(false);
      setHud(makeInitialHud(name, room, weapon));
      setPhase('playing');
    },
    [room, showToast],
  );

  const leaveArena = useCallback((): void => {
    clientRef.current?.dispose();
    clientRef.current = null;
    (window as unknown as { __armoryGame?: ArenaClient }).__armoryGame = undefined;
    setPhase('menu');
    setReconnecting(false);
    setHud(null);
    setFeed([]);
    setPopups([]);
    setFlash(null);
    setLastDeathBy(null);
  }, []);

  const selectWeapon = (id: WeaponId): void => {
    clientRef.current?.selectWeapon(id);
  };

  const onActionDown = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture is optional */
    }
    clientRef.current?.pressAction();
  };
  const onActionUp = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    e.preventDefault();
    clientRef.current?.releaseAction();
  };
  const onActionCancel = (): void => {
    clientRef.current?.cancelAction();
  };
  const onBlockDown = (e: ReactPointerEvent<HTMLButtonElement>): void => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture is optional */
    }
    clientRef.current?.pressBlock();
  };
  const onBlockUp = (): void => {
    clientRef.current?.releaseBlock();
  };

  const def = hud ? WEAPON_BY_ID[hud.weapon] : WEAPON_BY_ID.rings;
  const cdMs = hud ? Math.max(0, hud.cooldownMs) : 0;
  const cdPct = hud
    ? !hud.alive
      ? 0
      : hud.ready
        ? 100
        : Math.max(0, Math.min(100, (1 - cdMs / Math.max(1, hud.cooldownMaxMs)) * 100))
    : 0;
  const cooldownLabel = hud
    ? !hud.alive
      ? 'DOWN'
      : hud.swapping
        ? `SWAP ${(hud.swapMs / 1000).toFixed(1)}s`
        : hud.charging
          ? `CHARGE ${Math.round(hud.charge * 100)}%`
          : hud.healingMs > 0
            ? 'HEALING'
            : hud.ready
              ? 'READY'
              : `${(cdMs / 1000).toFixed(1)}s`
    : 'READY';
  const chargeable = def.id === 'mjolnir' || def.id === 'repulsor';
  const holdLabel = def.id === 'mjolnir' ? 'HOLD: LIGHTNING' : def.id === 'repulsor' ? 'HOLD: BEAM' : '';
  const hpPct = hud ? Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100)) : 100;
  const hpClass = hpPct > 50 ? 'good' : hpPct > 25 ? 'mid' : 'low';
  const respawnLeft = hud ? Math.max(0, Math.ceil(hud.respawnIn)) : 0;

  let lbRows: ArenaHud['leaderboard'] = [];
  if (hud) {
    const limit = touchUI ? 3 : 6;
    lbRows = hud.leaderboard.slice(0, limit);
    const me = hud.leaderboard.find((r) => r.isMe);
    if (me && !lbRows.some((r) => r.isMe) && hud.leaderboard.length > limit) {
      lbRows = [...lbRows.slice(0, limit - 1), me];
    }
  }
  const rankOf = (id: string): number => (hud ? hud.leaderboard.findIndex((r) => r.id === id) + 1 : 1);
  const myRank = hud ? rankOf(hud.myId) : 1;
  const pingClass = !hud ? 'wait' : hud.ping <= 0 ? 'wait' : hud.ping < 120 ? 'good' : hud.ping < 260 ? 'ok' : 'bad';
  const pingText = !hud || hud.ping <= 0 ? '—' : `${hud.ping} ms`;
  const canStart = phase === 'playing' && !!hud && hud.alive;
  const actionText = !hud
    ? def.actionLabel
    : !hud.alive
      ? '…'
      : hud.charging
        ? `${Math.round(hud.charge * 100)}%`
        : hud.swapping
          ? 'SWAP'
          : hud.ready
            ? def.actionLabel
            : `${(cdMs / 1000).toFixed(1)}s`;
  const respawnTip = hud ? RESPAWN_TIPS[Math.floor(hud.deaths) % RESPAWN_TIPS.length] : RESPAWN_TIPS[0];
  const liveFeed = feed.slice(-3);

  return (
    <div className={`app ${touchUI ? 'touch' : ''} ${phase !== 'playing' ? 'in-menu' : ''} ${showHint ? 'hinting' : ''}`}>
      <canvas ref={canvasRef} className="game-canvas" aria-label="Armory Yard multiplayer arena" />
        <div className="vignette" aria-hidden="true" />

      {phase === 'playing' && hud && (
        <>
          <div className="vignette" />
          <div className="top-shade" />

          <div className="hud">
            <div className="hud-col hud-left">
              <div className="score-strip" aria-label="Your score">
                <span className="score-cell score-main">
                  <i>Score</i>
                  <b key={hud.score}>{hud.score.toLocaleString('en-US')}</b>
                </span>
                <span className="score-cell">
                  <i>Kills</i>
                  <b>{hud.kills}</b>
                </span>
                <span className="score-cell">
                  <i>Deaths</i>
                  <b>{hud.deaths}</b>
                </span>
              </div>

              <section className={`weapon-panel ${hud.healingMs > 0 ? 'healing' : ''}`} style={{ '--accent': def.accent } as CSSProperties}>
                <div className="wp-top">
                  <div className="weapon-icon">
                    <WeaponIcon id={def.id} />
                  </div>
                  <div className="weapon-text">
                    <div className="weapon-name-row">
                      <span className="weapon-name">{def.short}</span>
                      <span className={`cooldown-label ${hud.healingMs > 0 ? 'healing' : ''} ${hud.ready && hud.alive && !hud.charging && hud.healingMs <= 0 ? 'ready' : ''}`}>
                        {cooldownLabel}
                      </span>
                    </div>
                    <div className="weapon-hint">{touchUI ? def.touchHint : def.hint}</div>
                  </div>
                </div>
                <div className="health-row">
                  <span className="health-label">{hud.protected ? 'SHIELD' : hud.blocking ? 'GUARD' : hud.healingMs > 0 ? 'HEAL' : 'HP'}</span>
                  <div className="health-track">
                    <div className={`health-fill ${hpClass} ${hud.healingMs > 0 ? 'healing' : ''}`} style={{ width: `${hpPct}%` }} />
                  </div>
                  <span className="health-value">
                    {Math.max(0, Math.round(hud.hp))}
                    <small>/{hud.maxHp}</small>
                  </span>
                </div>
                <div className="wp-bars">
                  <div className="cooldown-track">
                    <div className={`cooldown-fill ${hud.ready && hud.alive ? 'ready' : ''}`} style={{ width: `${cdPct}%` }} />
                  </div>
                  {hud.charging && (
                    <div className="charge-track">
                      <div className="charge-fill" style={{ width: `${Math.round(hud.charge * 100)}%` }} />
                    </div>
                  )}
                </div>
              </section>

              <div className="kill-feed" aria-live="polite">
                {liveFeed.map((item) =>
                  item.kind === 'kill' && item.weapon ? (
                    <div key={item.id} className="feed-item kill">
                      <span className={`feed-name ${item.killerId === hud.myId ? 'me' : ''}`}>{item.killerName}</span>
                      <span
                        className="feed-weapon"
                        style={{ color: WEAPON_BY_ID[item.weapon].accent }}
                        title={WEAPON_BY_ID[item.weapon].name}
                      >
                        <WeaponIcon id={item.weapon} />
                      </span>
                      <span className={`feed-name victim ${item.victimId === hud.myId ? 'me' : ''}`}>{item.victimName}</span>
                    </div>
                  ) : (
                    <div key={item.id} className="feed-item info">
                      {item.text}
                    </div>
                  ),
                )}
              </div>
            </div>

            <div className="hud-col hud-right">
              <div className="brand">
                <span className="brand-title">Armory Yard</span>
                <span className="brand-sub">
                  {roomLabel(hud.room)} · {hud.playerCount} in yard
                </span>
              </div>

              <Minimap hud={hud} />

              <aside className={`ranks ${ranksOpen ? 'open' : 'closed'}`} aria-label="Live ranks">
                <button
                  type="button"
                  className="ranks-head"
                  onClick={(e) => {
                    setRanksOpen((v) => !v);
                    e.currentTarget.blur();
                  }}
                  aria-expanded={ranksOpen}
                  aria-label={ranksOpen ? 'Hide ranks' : 'Show ranks'}
                >
                  <span className="ranks-title">
                    <TrophyIcon size={13} /> Ranks
                  </span>
                  <span className="ranks-me">
                    #{myRank} · {hud.kills}K
                  </span>
                  <ChevronIcon open={ranksOpen} size={14} />
                </button>
                {ranksOpen && (
                  <div className="ranks-rows">
                    {lbRows.map((row) => (
                      <div
                        key={row.id}
                        className={`lb-row ${row.isMe ? 'me' : ''} ${row.bot ? 'bot' : ''}`}
                        style={{ '--accent': WEAPON_BY_ID[row.weapon].accent } as CSSProperties}
                      >
                        <span className="lb-rank">{rankOf(row.id)}</span>
                        <span className="lb-dot" />
                        <span className="lb-name">{row.name}</span>
                        <span className="lb-kills">{row.kills}</span>
                      </div>
                    ))}
                    {lbRows.length === 0 && <div className="lb-empty">Waiting for fighters…</div>}
                  </div>
                )}
                <div className="ranks-foot">
                  <span className={`ping-dot ${pingClass}`} />
                  <span className="ranks-ping">{pingText}</span>
                </div>
              </aside>

              <div className="hud-tools">
                <button
                  type="button"
                  className="tool-btn"
                  onClick={toggleSound}
                  aria-label={muted ? 'Turn sound on' : 'Mute sound'}
                  title={muted ? 'Sound off' : 'Sound on'}
                >
                  <SoundIcon muted={muted} size={17} />
                </button>
                <button
                  type="button"
                  className={`tool-btn ${copied ? 'done' : ''}`}
                  onClick={() => void shareArena()}
                  aria-label="Copy arena link"
                  title="Copy arena link"
                >
                  {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
                </button>
                <button
                  type="button"
                  className={`tool-btn ${helpOpen ? 'on' : ''}`}
                  onClick={(e) => {
                    setHelpOpen((v) => !v);
                    e.currentTarget.blur();
                  }}
                  aria-label="Controls"
                  aria-expanded={helpOpen}
                  title="Controls"
                >
                  <HelpIcon size={17} />
                </button>
                {helpOpen && (
                  <div className="controls-pop" role="note">
                    {touchUI ? (
                      <>
                        <div><b>Left thumb</b> move</div>
                        <div><b>Right side</b> drag to aim, release to shoot</div>
                        <div><b>Tap</b> shoot the nearest rival</div>
                        <div><b>FIRE</b> hold to charge</div>
                        <div><b>Dock</b> swap weapon</div>
                      </>
                    ) : (
                      <>
                        <div><b>W A S D</b> move</div>
                        <div><b>Click</b> attack</div>
                        <div><b>Hold click / Space</b> charge</div>
                        <div><b>1–6 / Q E</b> swap weapon</div>
                        <div><b>Hold F</b> block</div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {!touchUI && (
              <div className="net-pills" aria-label="Connection">
                <span className={`ping-dot ${pingClass}`} />
                <span className="net-item">{pingText}</span>
                <span className="net-sep">/</span>
                <span className="net-item">
                  {hud.playerCount} {hud.playerCount === 1 ? 'player' : 'players'}
                </span>
              </div>
            )}

            {!hud.alive && (
              <>
                <div className="respawn-scrim" />
                <div className="respawn" role="status" aria-live="assertive">
                  <div className="respawn-kicker">{lastDeathBy ? `Down by ${lastDeathBy}` : 'You are down'}</div>
                  <div className="respawn-row">
                    <div className="respawn-title">Respawn</div>
                    <div className="respawn-count">{respawnLeft}</div>
                  </div>
                  <div className="respawn-tip">{respawnTip}</div>
                </div>
              </>
            )}
          </div>

          <nav className="dock" aria-label="Weapon picker">
            {WEAPONS.map((w, i) => {
              const active = w.id === hud.weapon;
              const wCd = !active && hud.alive ? (hud.cooldowns[w.id] ?? 0) : 0;
              const barPct = active
                ? cdPct
                : Math.max(0, 100 - (wCd / Math.max(1, WEAPON_BY_ID[w.id].cooldownMs)) * 100);
              return (
                <button
                  key={w.id}
                  type="button"
                  className={`dock-btn ${active ? 'active' : ''} ${wCd > 150 ? 'cooling' : ''} ${active && hud.healingMs > 0 ? 'healing' : ''}`}
                  style={{ '--accent': w.accent } as CSSProperties}
                  onClick={(e) => {
                    selectWeapon(w.id);
                    e.currentTarget.blur();
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                  aria-label={w.name}
                  aria-pressed={active}
                >
                  <span className="dock-key">{i + 1}</span>
                  <span className="dock-icon">
                    <WeaponIcon id={w.id} />
                  </span>
                  <span className="dock-name">{w.short}</span>
                  <span className="dock-bar" aria-hidden="true">
                    <span className="dock-cd" style={{ width: `${barPct}%` }} />
                  </span>
                  {active && !hud.ready && cdMs > 150 && <span className="dock-timer">{Math.ceil(cdMs / 1000)}s</span>}
                  {wCd > 150 && <span className="dock-timer dock-timer-off">{Math.ceil(wCd / 1000)}s</span>}
                </button>
              );
            })}
          </nav>

          {touchUI && (
            <>
              <MoveStick
                onMove={(x, y) => clientRef.current?.setMoveInput(x, y)}
                onUnlock={() => clientRef.current?.unlockAudio()}
              />
              <div className="mobile-controls" style={{ '--accent': def.accent } as CSSProperties}>
                {hud.weapon === 'shield' && (
                  <button
                    type="button"
                    className={`touch-btn block ${hud.blocking ? 'held' : ''}`}
                    onPointerDown={onBlockDown}
                    onPointerUp={onBlockUp}
                    onPointerCancel={onBlockUp}
                    onLostPointerCapture={onBlockUp}
                    onContextMenu={(e) => e.preventDefault()}
                    aria-label="Hold to block with the shield"
                  >
                    BLOCK
                  </button>
                )}
                <button
                  type="button"
                  className={`touch-btn action ${!canStart ? 'dim' : ''}`}
                  onPointerDown={onActionDown}
                  onPointerUp={onActionUp}
                  onPointerCancel={onActionCancel}
                  onLostPointerCapture={onActionCancel}
                  onContextMenu={(e) => e.preventDefault()}
                  aria-label={`${def.actionLabel}: ${def.name}`}
                >
                  <span className="touch-label">{actionText}</span>
                  {chargeable && holdLabel && !hud.charging && hud.ready && <span className="touch-sub">{holdLabel}</span>}
                </button>
              </div>
              {showHint && (
                <div className="hint-card" role="note">
                  <div className="hint-title">How to fight</div>
                  <ul className="hint-list">
                    <li><b>Left thumb</b> move</li>
                    <li><b>Right side</b> drag to aim, release to shoot</li>
                    <li><b>Tap</b> fire at the nearest rival</li>
                  </ul>
                  <button
                    type="button"
                    className="hint-btn"
                    onClick={(e) => {
                      dismissHint();
                      e.currentTarget.blur();
                    }}
                  >
                    GOT IT
                  </button>
                </div>
              )}
            </>
          )}

          {flash && <div key={flash.id} className={`screen-flash ${flash.kind}`} />}

          <div className="popups">
            {popups.map((p) => (
              <div key={p.id} className={`popup ${p.kind}`} style={{ left: p.x, top: p.y }}>
                <span className="popup-main">{p.text}</span>
                {p.sub && <span className="popup-sub">{p.sub}</span>}
              </div>
            ))}
          </div>

          {reconnecting && (
            <div className="reconnect" role="alertdialog" aria-label="Connection lost">
              <div className="reconnect-card">
                <div className="spinner" aria-hidden="true" />
                <div className="reconnect-title">Connection lost</div>
                <div className="reconnect-note">Rejoining the yard…</div>
                <button type="button" className="leave-btn" onClick={leaveArena}>
                  Leave arena
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {phase !== 'playing' && (
        <EntryScreen
          initialName={savedName}
          initialWeapon={savedWeapon}
          room={room}
          joining={phase === 'joining'}
          load={assetState}
          error={joinError}
          copied={copied}
          muted={muted}
          perfMode={perfMode}
          onEnter={(name, weapon) => void handleEnter(name, weapon)}
          onShare={() => void shareArena()}
          onToggleSound={toggleSound}
          onTogglePerf={togglePerf}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
