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
  onEnter: (name: string, weapon: WeaponId) => void;
  onShare: () => void;
  onToggleSound: () => void;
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
  onEnter,
  onShare,
  onToggleSound,
}: EntryScreenProps): React.ReactElement {
  const [name, setName] = useState(initialName);
  const [weapon, setWeapon] = useState<WeaponId>(initialWeapon);
  const [touched, setTouched] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const touch = isTouchViewport();
  const clean = name.replace(/\s+/g, ' ').trim();
  const nameError = clean.length < 2 ? 'Use at least 2 characters for your fighter name.' : '';
  const showNameError = touched && !!nameError;

  const controls: [string, string][] = touch
    ? [
        ['Left pad', 'Move'],
        ['Tap rival', 'Aim and attack'],
        ['FIRE button', 'Hold to charge'],
        ['BLOCK', 'Hold with the shield'],
        ['Dock / NEXT', 'Swap weapon'],
        ['Gold bolt', 'Cut all cooldowns'],
      ]
    : [
        ['W A S D', 'Move'],
        ['Click', 'Attack at cursor'],
        ['Hold click / Space', 'Charge Mjolnir or beam'],
        ['1–6 / Q E', 'Swap weapon'],
        ['Hold F', 'Shield block'],
        ['Gold bolt', 'Cut all cooldowns'],
      ];

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    setTouched(true);
    if (joining || nameError) return;
    onEnter(clean, weapon);
  };

  const chosen = WEAPONS.find((w) => w.id === weapon) ?? WEAPONS[0];

  return (
    <div className="entry" role="dialog" aria-modal="true" aria-label="Join the arena">
      <div className="entry-aura" aria-hidden="true" />
      <form className="entry-card" onSubmit={submit} style={{ '--accent': chosen.accent } as CSSProperties}>
        <header className="entry-head">
          <div className="entry-kicker">
            <span className="live-dot" /> Multiplayer weapon arena
          </div>
          <h1 className="entry-title">
            Armory <em>Yard</em>
          </h1>
          <p className="entry-tagline">Six weapons, one big arena. Pick a weapon, send the link, and fight.</p>
        </header>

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
          {showNameError ? nameError : '2–14 characters. It floats above your fighter.'}
        </div>

        <div className="field-label weapon-label">Start with</div>
        <div className="weapon-grid" role="radiogroup" aria-label="Weapon">
          {WEAPONS.map((w) => {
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

        {error && (
          <div className="join-error" role="alert">
            {error}
          </div>
        )}

        {!load.done && (
          <div className="load-bar" role="progressbar" aria-valuemin={0} aria-valuemax={load.total} aria-valuenow={load.loaded} aria-label="Loading fighters and weapons">
            <span style={{ width: `${Math.round((load.loaded / Math.max(1, load.total)) * 100)}%` }} />
          </div>
        )}

        <button type="submit" className="enter-btn" disabled={joining || !load.done}>
          <span>{joining ? 'Entering the yard…' : !load.done ? `Loading fighters… ${load.loaded}/${load.total}` : 'Play now'}</span>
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
            <span>{copied ? 'Link copied' : 'Copy link'}</span>
          </button>
          <button type="button" className="link-btn" onClick={onToggleSound} aria-pressed={!muted}>
            <SoundIcon muted={muted} size={15} />
            <span>{muted ? 'Sound off' : 'Sound on'}</span>
          </button>
          <button
            type="button"
            className="link-btn help-toggle"
            onClick={() => setHelpOpen((v) => !v)}
            aria-expanded={helpOpen}
          >
            <span>How to play</span>
            <ChevronIcon open={helpOpen} size={14} />
          </button>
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
            <p className="help-note">
              Swap weapons any time, but each swap takes a short pause and every weapon keeps its own cooldown. The
              weapon that lands the last hit gets the kill. The centre of the yard is wide open; walls and pillars block
              attacks, so use them for cover. Bots fill the yard, and gold lightning cuts every cooldown by 2.6 s.
            </p>
          </section>
        )}
      </form>
      <div className="entry-foot">
        No account. No download. Share the link so friends land in the same yard.
        <span className="entry-credit">3D models: KayKit Adventurers (Kay Lousberg, CC0) · Kenney Blaster Kit (CC0)</span>
      </div>
    </div>
  );
}
