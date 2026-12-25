import { useState, type CSSProperties, type FormEvent } from 'react';
import { CheckIcon, ChevronIcon, CopyIcon, SoundIcon, WeaponArt } from './Icons';
import { WEAPONS, type WeaponId } from '../game/types';
import type { AssetProgress } from '../game/assets';

interface EntryScreenProps {
  initialName: string;
  initialWeapon: WeaponId;
  room: string;
  joining: boolean;
  load: AssetProgress;
  error: string;
  copied: boolean;
  muted: boolean;
  perfMode: boolean;
  onEnter: (name: string, weapon: WeaponId) => void;
  onShare: () => void;
  onToggleSound: () => void;
  onTogglePerf: () => void;
}

const isTouchViewport = (): boolean =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(pointer: coarse)').matches ||
    window.innerWidth <= 820 ||
    (window.innerHeight <= 540 && window.innerWidth <= 1024));

export const roomLabel = (room: string): string => (room === 'main' ? 'Yard 01' : `Room ${room.toUpperCase()}`);

export function EntryScreen({
  initialName,
  initialWeapon,
  room,
  joining,
  load,
  error,
  copied,
  muted,
  perfMode,
  onEnter,
  onShare,
  onToggleSound,
  onTogglePerf,
}: EntryScreenProps): React.ReactElement {
  const [name, setName] = useState(initialName);
  const [weapon, setWeapon] = useState<WeaponId>(initialWeapon);
  const [touched, setTouched] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const touch = isTouchViewport();
  const clean = name.replace(/\s+/g, ' ').trim();
  const nameError = clean.length < 2 ? 'Name needs 2–14 characters.' : '';
  const showNameError = touched && !!nameError;

  const controls: [string, string][] = touch
    ? [
        ['Left thumb', 'Move'],
        ['Right side', 'Drag to aim, release to shoot'],
        ['Short tap', 'Shoot the nearest rival'],
        ['FIRE', 'Hold to charge'],
        ['Dock', 'Swap weapon'],
      ]
    : [
        ['W A S D', 'Move'],
        ['Click', 'Attack'],
        ['Hold click / Space', 'Charge'],
        ['1–6 / Q E', 'Swap weapon'],
        ['Hold F', 'Block'],
      ];

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    setTouched(true);
    if (joining || nameError) return;
    onEnter(clean, weapon);
  };

  const chosen = WEAPONS.find((w) => w.id === weapon) ?? WEAPONS[0];
  const pct = Math.round((load.loaded / Math.max(1, load.total)) * 100);

  return (
    <div className="entry" role="dialog" aria-modal="true" aria-label="Join the arena">
      <div className="entry-bg" aria-hidden="true">
        <span className="entry-bg-word">ARMORY</span>
        <span className="entry-stripe s1" />
        <span className="entry-stripe s2" />
      </div>
      <form className="entry-card" onSubmit={submit} style={{ '--accent': chosen.accent } as CSSProperties}>
        <header className="entry-head">
          <div className="entry-kicker">
            <span className="live-dot" /> Multiplayer arena
          </div>
          <h1 className="entry-title">
            <span className="t1">Armory</span>
            <span className="t2">Yard</span>
          </h1>
          <p className="entry-tagline">Six weapons. One yard. Pick one and fight.</p>
        </header>

        <div className="entry-name">
          <label className="field-label" htmlFor="fighter-name">
            Fighter name
          </label>
          <input
            id="fighter-name"
            className={`name-input ${showNameError ? 'invalid' : ''}`}
            value={name}
            onChange={(e) => setName(e.target.value.replace(/[\u0000-\u001f<>]/g, '').slice(0, 14))}
            onBlur={() => setTouched(true)}
            placeholder="Type your name"
            maxLength={14}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="words"
            spellCheck={false}
            enterKeyHint="go"
            disabled={joining}
          />
          <div className={`field-help ${showNameError ? 'bad' : ''}`}>
            {showNameError ? nameError : 'Shown above your fighter.'}
          </div>
        </div>

        <div className="entry-right">
          <div className="field-label weapon-label">Start with</div>
          <div className="weapon-grid" role="radiogroup" aria-label="Weapon">
            {WEAPONS.map((w, i) => {
              const selected = w.id === weapon;
              return (
                <button
                  key={w.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`pick ${selected ? 'selected' : ''}`}
                  style={{ '--accent': w.accent } as CSSProperties}
                  onClick={() => setWeapon(w.id)}
                  disabled={joining}
                >
                  <span className="pick-no" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="pick-art">
                    <WeaponArt id={w.id} />
                  </span>
                  <span className="pick-text">
                    <span className="pick-name">{w.name}</span>
                    <span className="pick-desc">{w.desc}</span>
                  </span>
                  <span className="pick-check" aria-hidden="true">
                    <CheckIcon size={13} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="entry-actions">
          {error && (
            <div className="join-error" role="alert">
              {error}
            </div>
          )}

          {!load.done && (
            <div
              className="load-bar"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={load.total}
              aria-valuenow={load.loaded}
              aria-label="Loading fighters and weapons"
            >
              <span style={{ width: `${pct}%` }} />
            </div>
          )}

          <button type="submit" className="enter-btn" disabled={joining || !load.done}>
            <span className="enter-btn-main">
              {joining ? 'ENTERING…' : !load.done ? `LOADING ${load.loaded}/${load.total}` : 'PLAY'}
            </span>
            <span className="enter-arrow" aria-hidden="true">
              →
            </span>
          </button>

          <div className="entry-links">
            <span className="room-chip">
              <span className="live-dot" /> {roomLabel(room)}
            </span>
            <button type="button" className={`link-btn ${copied ? 'done' : ''}`} onClick={onShare}>
              {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
              <span>{copied ? 'Copied' : 'Copy link'}</span>
            </button>
            <button type="button" className="link-btn" onClick={onToggleSound} aria-pressed={!muted}>
              <SoundIcon muted={muted} size={15} />
              <span>{muted ? 'Sound off' : 'Sound on'}</span>
            </button>
            <button
              type="button"
              className="link-btn perf-toggle"
              onClick={onTogglePerf}
              aria-pressed={perfMode}
              title="Lower resolution, no hair meshes and fewer effects for weak phones"
            >
              <span>{perfMode ? 'Performance: on' : 'Performance mode'}</span>
            </button>
            <button
              type="button"
              className="link-btn help-toggle"
              onClick={() => setHelpOpen((v) => !v)}
              aria-expanded={helpOpen}
            >
              <span>Controls</span>
              <ChevronIcon open={helpOpen} size={14} />
            </button>
          </div>
        </div>

        {helpOpen && (
          <section className="entry-help" aria-label="How to play">
            <ul className="ctrl-list">
              {controls.map(([key, text]) => (
                <li key={key}>
                  <span className="keycap">{key}</span>
                  <span>{text}</span>
                </li>
              ))}
            </ul>
            <p className="help-note">Every swap takes a moment, and each weapon keeps its own cooldown. Gold bolts cut 2.6 s off all cooldowns.</p>
          </section>
        )}
      </form>
      <div className="entry-foot">
        <span>Send the link to a friend.</span>
        <span className="entry-credit">
          Bodies + animations: Quaternius Universal Base Characters, UAL 1+2 (CC0) · Hair: Quaternius (CC0) · Shield: KayKit (CC0) · Blaster: Kenney (CC0) ·
          Armour and staff built in code · Fonts: Barlow (SIL OFL)
        </span>
      </div>
    </div>
  );
}
