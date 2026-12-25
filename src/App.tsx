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
  'The shield blocks 70% of damage. Hold BLOCK when a hammer flies at you.',
  'Walls and pillars stop attacks. Step behind cover to break a fight.',
  'Gold lightning cuts 2.6 s off every cooldown. Grab it before the next fight.',
  'The gauntlet hits hard up close. Switch before you get close, not after.',
  'Sling portals land after a short delay. Aim where the rival is going.',
  'Swap weapons while you dodge. Each weapon keeps its own cooldown.',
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

function Joystick({
  onMove,
  onUnlock,
}: {
  onMove: (x: number, y: number) => void;
  onUnlock: () => void;
}): React.ReactElement {
  const ref = useRef<HTMLDivElement | null>(null);
  const activeId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const update = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const reach = Math.max(20, r.width / 2 - 14);
    let dx = (e.clientX - cx) / reach;
    let dy = (e.clientY - cy) / reach;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    setKnob({ x: dx, y: dy });
    onMove(dx, -dy);
  };

  const down = (e: ReactPointerEvent<HTMLDivElement>): void => {
    e.preventDefault();
    onUnlock();
    activeId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture is optional */
    }
    update(e);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (activeId.current !== e.pointerId) return;
    e.preventDefault();
    update(e);
  };
  const up = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (activeId.current !== e.pointerId) return;
    activeId.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  return (
    <div
      className="joystick"
      ref={ref}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Move fighter"
    >
      <span className="joystick-arrow up">▲</span>
      <span className="joystick-arrow down">▼</span>
      <span className="joystick-arrow left">◀</span>
      <span className="joystick-arrow right">▶</span>
      <div className="joystick-knob" style={{ transform: `translate(${knob.x * 32}px, ${knob.y * 32}px)` }} />
    </div>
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
  const [muted, setMuted] = useState<boolean>(() => readSaved<string>('armory.muted', '0') === '1');
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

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

  const showToast = useCallback((text: string): void => {
    if (!mountedRef.current) return;
    setToast(text);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      if (mountedRef.current) setToast(null);
    }, 2600);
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
          await navigator.share({ title: 'Armory Yard', text: 'Fight me in Armory Yard, a multiplayer weapons arena.', url });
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
    showToast('Link copied. Send it to a friend.');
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
      });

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
  const cycle = (): void => {
    clientRef.current?.cycleWeapon(1);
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
    ? hud.charging
      ? `CHARGING ${Math.round(hud.charge * 100)}%`
      : !hud.alive
        ? 'RESPAWNING'
        : hud.swapping
          ? `SWAP ${(hud.swapMs / 1000).toFixed(1)}s`
          : hud.ready
            ? 'READY'
            : `${(cdMs / 1000).toFixed(1)}s`
    : 'READY';
  const holdLabel = def.id === 'mjolnir' ? 'HOLD: CHARGE' : def.id === 'repulsor' ? 'HOLD: UNIBEAM' : '';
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
  const pingText = !hud || hud.ping <= 0 ? '— ms' : `${hud.ping} ms`;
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
    <div className={`app ${touchUI ? 'touch' : ''} ${phase !== 'playing' ? 'in-menu' : ''}`}>
      <canvas ref={canvasRef} className="game-canvas" aria-label="Armory Yard multiplayer arena" />

      {phase === 'playing' && hud && (
        <>
          <div className="vignette" />
          <div className="top-shade" />

          <div className="hud">
            <div className="hud-col hud-left">
              <div className="brand">
                <svg className="brand-sigil" viewBox="0 0 40 40" aria-hidden="true">
                  <polygon points="20,2 36,11 36,29 20,38 4,29 4,11" fill="rgba(8,12,24,0.6)" stroke="#f1c25c" strokeWidth="1.8" />
                  <circle cx="20" cy="20" r="7" fill="none" stroke="#f1c25c" strokeWidth="2.4" />
                  <circle cx="20" cy="20" r="2.4" fill="#f1c25c" />
                </svg>
                <div className="brand-text">
                  <div className="brand-title">Armory Yard</div>
                  <div className="brand-sub">
                    {roomLabel(hud.room)} · {hud.playerCount} in yard
                  </div>
                </div>
              </div>

              <section className="weapon-panel" style={{ '--accent': def.accent } as CSSProperties}>
                <div className="wp-top">
                  <div className="weapon-icon">
                    <WeaponIcon id={def.id} />
                  </div>
                  <div className="weapon-text">
                    <div className="weapon-name-row">
                      <span className="weapon-name">{def.short}</span>
                      <span className={`cooldown-label ${hud.ready && hud.alive && !hud.charging ? 'ready' : ''}`}>{cooldownLabel}</span>
                    </div>
                    <div className="weapon-extra">
                      <div className="weapon-origin">
                        {def.origin} · {def.role}
                      </div>
                      <div className="weapon-hint">{touchUI ? def.touchHint : def.hint}</div>
                    </div>
                    <div className="health-row">
                      <span className="health-label">{hud.protected ? 'Shield' : hud.blocking ? 'Guard' : 'HP'}</span>
                      <div className="health-track">
                        <div className={`health-fill ${hpClass}`} style={{ width: `${hpPct}%` }} />
                      </div>
                      <span className="health-value">
                        {Math.max(0, Math.round(hud.hp))}
                        <small>/{hud.maxHp}</small>
                      </span>
                    </div>
                  </div>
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

              <div className="score-chip" aria-label="Your score">
                <span className="score-item score-main">
                  <i>Score</i>
                  <b key={hud.score}>{hud.score.toLocaleString('en-US')}</b>
                </span>
                <span className="score-item">
                  <i>Kills</i>
                  <b>{hud.kills}</b>
                </span>
                <span className="score-item">
                  <i>Deaths</i>
                  <b>{hud.deaths}</b>
                </span>
              </div>

              <div className="kill-feed" aria-live="polite">
                {liveFeed.map((item) =>
                  item.kind === 'kill' && item.weapon ? (
                    <div key={item.id} className="feed-item kill">
                      <span className={`feed-name ${item.killerId === hud.myId ? 'me' : ''}`}>{item.killerName}</span>
                      <span className="feed-weapon" style={{ color: WEAPON_BY_ID[item.weapon].accent }} title={WEAPON_BY_ID[item.weapon].name}>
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
                  <span className="ranks-room">{roomLabel(hud.room)}</span>
                  <span className="ranks-ping">{pingText}</span>
                </div>
              </aside>

              <div className="hud-tools">
                <button type="button" className="tool-btn" onClick={toggleSound} aria-label={muted ? 'Turn sound on' : 'Mute sound'} title={muted ? 'Sound off' : 'Sound on'}>
                  <SoundIcon muted={muted} size={17} />
                </button>
                <button type="button" className={`tool-btn ${copied ? 'done' : ''}`} onClick={() => void shareArena()} aria-label="Copy arena link" title="Copy arena link">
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
                        <div><b>Pad</b> move</div>
                        <div><b>Tap rival</b> aim + attack</div>
                        <div><b>Hold FIRE</b> charge</div>
                        <div><b>BLOCK</b> guard (shield)</div>
                        <div><b>NEXT / dock</b> swap weapon</div>
                        <div><b>Gold bolt</b> cut cooldowns</div>
                      </>
                    ) : (
                      <>
                        <div><b>W A S D</b> move</div>
                        <div><b>Click</b> attack at cursor</div>
                        <div><b>Hold click / Space</b> charge</div>
                        <div><b>1–6 / Q E</b> swap weapon</div>
                        <div><b>Hold F</b> guard (shield)</div>
                        <div><b>Gold bolt</b> cut cooldowns</div>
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
                <span className="net-sep">·</span>
                <span className="net-item">
                  {hud.playerCount} {hud.playerCount === 1 ? 'player' : 'players'}
                </span>
                <span className="net-sep">·</span>
                <span className="net-item net-room">{roomLabel(hud.room)}</span>
              </div>
            )}

            {!hud.alive && (
              <>
                <div className="respawn-scrim" />
                <div className="respawn" role="status" aria-live="assertive">
                  <div className="respawn-kicker">{lastDeathBy ? `Taken down by ${lastDeathBy}` : 'You were dusted'}</div>
                  <div className="respawn-title">Respawning</div>
                  <div className="respawn-count">{respawnLeft}</div>
                  <div className="respawn-tip">{respawnTip}</div>
                </div>
              </>
            )}
          </div>

          <nav className="dock" aria-label="Weapon picker">
            {WEAPONS.map((w, i) => {
              const active = w.id === hud.weapon;
              const wCd = !active && hud.alive ? (hud.cooldowns[w.id] ?? 0) : 0;
              return (
                <button
                  key={w.id}
                  type="button"
                  className={`dock-btn ${active ? 'active' : ''} ${wCd > 150 ? 'cooling' : ''}`}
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
                  {active && <span className="dock-cd" style={{ width: `${cdPct}%` }} />}
                  {active && !hud.ready && cdMs > 150 && <span className="dock-timer">{Math.ceil(cdMs / 1000)}s</span>}
                  {wCd > 150 && <span className="dock-timer dock-timer-off">{Math.ceil(wCd / 1000)}s</span>}
                </button>
              );
            })}
          </nav>

          {touchUI && (
            <>
              <Joystick
                onMove={(x, y) => clientRef.current?.setMoveInput(x, y)}
                onUnlock={() => clientRef.current?.unlockAudio()}
              />
              <div className="mobile-controls" style={{ '--accent': def.accent } as CSSProperties}>
                <button
                  type="button"
                  className="touch-btn next"
                  onClick={(e) => {
                    cycle();
                    e.currentTarget.blur();
                  }}
                  aria-label="Next weapon"
                >
                  NEXT
                </button>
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
                  {holdLabel && !hud.charging && hud.ready && <span className="touch-sub">{holdLabel}</span>}
                </button>
              </div>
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
                <div className="reconnect-note">Trying to get you back into the yard…</div>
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
          onEnter={(name, weapon) => void handleEnter(name, weapon)}
          onShare={() => void shareArena()}
          onToggleSound={toggleSound}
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
