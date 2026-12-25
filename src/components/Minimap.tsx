import { memo } from 'react';
import balance from '../../shared/balance.json';
import { WEAPON_BY_ID, type ArenaHud } from '../game/types';

const A = balance.arena;
const OBS = balance.obstacles as { x: number; z: number; w: number; d: number; h: number; kind: string }[];
const W = A.xMax - A.xMin;
const H = A.zMax - A.zMin;

const KIND_FILL: Record<string, string> = {
  wall: '#8a9cc8',
  ruin: '#6c7fb0',
  pillar: '#f2b53c',
  crate: '#b58056',
  crystal: '#7fe0ff',
  spire: '#7fe0ff',
  forge: '#ff9d45',
};

/**
 * Navigation map: the arena outline, landmarks, pickups, bots, rivals and your own arrow.
 * Memoised on the two arrays that change 10 times a second, so HUD ticks do not redraw the SVG.
 */
export const Minimap = memo(function Minimap({ hud }: { hud: ArenaHud }): React.ReactElement {
  const blips = [...hud.minimap].sort((a, b) => Number(a.isMe) - Number(b.isMe));
  return (
    <div className="minimap" aria-label="Arena map">
      <svg viewBox={`${A.xMin} ${A.zMin} ${W} ${H}`} role="img" aria-label="Map of the arena">
        <rect x={A.xMin} y={A.zMin} width={W} height={H} fill="#071022" />
        <rect x={A.xMin + 1} y={A.zMin + 1} width={W - 2} height={H - 2} fill="none" stroke="#233656" strokeWidth="1.2" />
        <circle cx={0} cy={0} r={18} fill="rgba(255,200,87,0.1)" stroke="rgba(255,200,87,0.75)" strokeWidth="1.4" />
        <circle cx={0} cy={-58} r={16} fill="rgba(112,214,255,0.1)" stroke="rgba(112,214,255,0.6)" strokeWidth="1.2" />
        <circle cx={56} cy={0} r={16} fill="rgba(255,181,46,0.1)" stroke="rgba(255,181,46,0.6)" strokeWidth="1.2" />
        <circle cx={-56} cy={0} r={16} fill="rgba(197,139,255,0.1)" stroke="rgba(197,139,255,0.6)" strokeWidth="1.2" />
        <circle cx={0} cy={58} r={16} fill="rgba(255,138,58,0.1)" stroke="rgba(255,138,58,0.6)" strokeWidth="1.2" />
        {OBS.map((o, i) => (
          <rect
            key={`o${i}`}
            x={o.x - o.w / 2}
            y={o.z - o.d / 2}
            width={o.w}
            height={o.d}
            fill={KIND_FILL[o.kind] ?? '#7a86a8'}
          />
        ))}
        {hud.pickups.map((pk) => (
          <g key={pk.id}>
            <circle cx={pk.x} cy={pk.z} r={3.4} fill="#ffd166" opacity={0.35} />
            <circle cx={pk.x} cy={pk.z} r={1.9} fill="#ffe9a6" />
          </g>
        ))}
        {blips.map((b) => {
          if (!b.alive) return null;
          const color = b.isMe ? '#ffd166' : b.bot ? '#ff9a4a' : '#74d8ff';
          const deg = (b.facing * 180) / Math.PI;
          return (
            <g key={b.id} transform={`translate(${b.x} ${b.z})`}>
              {b.isMe ? (
                <>
                  <circle r={5} fill={WEAPON_BY_ID[b.weapon].accent} opacity={0.35} />
                  <path
                    d="M0 -6.6 L4.4 4.6 L0 2.2 L-4.4 4.6 Z"
                    fill={color}
                    stroke="#050a14"
                    strokeWidth="0.8"
                    transform={`rotate(${180 - deg})`}
                  />
                </>
              ) : (
                <circle r={3.2} fill={color} stroke="#050a14" strokeWidth="0.8" />
              )}
            </g>
          );
        })}
        <text x={0} y={A.zMin + 9} textAnchor="middle" fontSize="9" fontWeight="800" fill="#e8f0ff">
          N
        </text>
      </svg>
      <span className="minimap-tag">MAP</span>
    </div>
  );
}, (prev, next) => prev.hud.minimap === next.hud.minimap && prev.hud.pickups === next.hud.pickups);
