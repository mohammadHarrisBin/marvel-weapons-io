import { useState, type CSSProperties, type FormEvent } from 'react';
import { WeaponIcon } from './Icons';
import { WEAPONS, type WeaponId } from '../game/types';

interface EntryScreenProps {
  initialName: string;
  initialWeapon: WeaponId;
  room: string;
  joining: boolean;
  error: string;
  onEnter: (name: string, weapon: WeaponId) => void;
  onShare: () => void;
}

const isTouchViewport = (): boolean =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 820);

export const roomLabel = (room: string): string => (room === 'main' ? 'Yard 01' : `Room ${room.toUpperCase()}`);

function ShareIcon(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="2.6" />
      <circle cx="6" cy="12" r="2.6" />
      <circle cx="18" cy="19" r="2.6" />
      <path d="M8.4 10.8l7.2-4.2M8.4 13.2l7.2 4.2" />
    </svg>
  );
}

export function EntryScreen({ initialName, initialWeapon, room, joining, error, onEnter, onShare }: EntryScreenProps): React.ReactElement {
  const [name, setName] = useState(initialName);
  const [weapon, setWeapon] = useState<WeaponId>(initialWeapon);
  const [touched, setTouched] = useState(false);
  const touch = isTouchViewport();
  const clean = name.replace(/\s+/g, ' ').trim();
  const nameError = clean.length < 2 ? 'Use at least 2 characters for your fighter name.' : '';
  const showNameError = touched && !!nameError;

  const controls: [string, string][] = touch
    ? [
        ['Left pad', 'Move around the open arena'],
        ['Tap rival / FIRE', 'Attack (tap the yard to aim)'],
        ['Hold FIRE', 'Charge Mjolnir or unibeam'],
        ['Hold BLOCK', 'Guard with the shield'],
        ['Dock / NEXT', 'Swap weapon (short pause)'],
        ['Lightning', 'Walk over it to cut cooldowns'],
      ]
    : [
        ['W A S D', 'Move around the open arena'],
        ['Click', 'Attack at the cursor'],
        ['Hold click / Space', 'Charge Mjolnir or unibeam'],
        ['1–6 / Q E / Right-click', 'Swap weapon (short pause)'],
        ['Hold F', 'Shield block stance'],
        ['Drag', 'Look around · map on the right'],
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
      <form className="entry-card" onSubmit={submit}>
        <header className="entry-head">
          <div className="entry-kicker">
            <span className="live-dot" /> Multiplayer weapon arena
          </div>
          <h1 className="entry-title">
            Armory <em>Yard</em>
          </h1>
          <p className="entry-tagline">All six legendary weapons, all yours. One huge bright arena with bots. The last hit takes the kill.</p>
        </header>

        <div className="entry-grid">
          <section className="entry-setup">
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

            <div className="field-label weapon-label">Choose your first weapon</div>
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
                    title={touch ? w.touchHint : w.hint}
                  >
                    <span className="pick-icon">
                      <WeaponIcon id={w.id} />
                    </span>
                    <span className="pick-text">
                      <span className="pick-name">{w.name}</span>
                      <span className="pick-role">{w.role}</span>
                    </span>
                    <span className="pick-check" aria-hidden="true">
                      ✓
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

            <button
              type="submit"
              className="enter-btn"
              disabled={joining}
              style={{ '--accent': chosen.accent } as CSSProperties}
            >
              <span>{joining ? 'Entering the yard…' : 'Enter arena'}</span>
              <span className="enter-arrow" aria-hidden="true">
                →
              </span>
            </button>

            <div className="entry-room-row">
              <span className="room-chip">
                <span className="live-dot" /> {roomLabel(room)}
              </span>
              <span className="room-note">Bots fill the arena · 3s respawn</span>
              <button type="button" className="share-btn" onClick={onShare}>
                <ShareIcon /> Share link
              </button>
            </div>
          </section>

          <aside className="entry-info">
            <div className="info-title">How to fight</div>
            <ul className="ctrl-list">
              {controls.map(([key, text]) => (
                <li key={key}>
                  <span className="keycap">{key}</span>
                  <span>{text}</span>
                </li>
              ))}
            </ul>
            <div className="info-tip">
              <strong>Kill rule:</strong> the weapon that lands the last hit gets the kill. Fall, and you respawn in 3
              seconds. You carry all six weapons: swap mid-fight from the dock (keys 1–6), but each swap has a short
              pause and every weapon keeps its own cooldown.
            </div>
            <div className="info-tip">
              <strong>Bots and pickups:</strong> AI fighters join any room with fewer than six fighters, so you always
              have someone to fight. Walk over the floating gold lightning to cut every cooldown by 2.6 seconds. Follow
              the minimap: the forge glows gold in the middle, the spire is north, amber ruins east, violet pit west,
              orange portal south. The middle of the yard is wide open, and when you brush a wall you slide along it
              instead of sticking.
            </div>
          </aside>
        </div>
      </form>
      <div className="entry-foot">
        No account. No download. Send the link so friends land in the same yard.
      </div>
    </div>
  );
}
