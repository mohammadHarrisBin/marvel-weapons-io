import balance from '../../shared/balance.json';
import { WEAPON_BY_ID, type ArenaHud } from '../game/types';

const A = balance.arena;
const OBS = balance.obstacles as { x: number; z: number; w: number; d: number; h: number; kind: string }[];
const W = A.xMax - A.xMin;
const H = A.zMax - A.zMin;

const KIND_FILL: Record<string, string> = {
  wall: 'rgba(158,178,216,0.85)',
  ruin: 'rgba(132,150,190,0.8)',
  pillar: 'rgba(236,192,104,0.95)',
  crate: 'rgba(180,128,80,0.92)',
  crystal: 'rgba(126,226,255,0.95)',
  spire: 'rgba(120,222,255,0.98)',
  forge: 'rgba(255,164,72,1)',
};

/** Navigation map: the whole arena, landmarks, pickups, bots, rivals and your own arrow. */
export function Minimap({ hud }: { hud: ArenaHud }): React.ReactElement {
  const blips = [...hud.minimap].sort((a, b) => Number(a.isMe) - Number(b.isMe));
  return (
    <div className="minimap" aria-label="Arena map">
      <svg viewBox={`${A.xMin} ${A.zMin} ${W} ${H}`} role="img" aria-label="Map of the arena">
        <rect x={A.xMin} y={A.zMin} width={W} height={H} fill="rgba(10,17,36,0.96)" />
        <g stroke="rgba(160,186,255,0.13)" strokeWidth="0.8">
          <line x1={0} y1={0} x2={0} y2={A.zMin} />
          <line x1={0} y1={0} x2={A.xMax} y2={0} />
          <line x1={0} y1={0} x2={A.xMin} y2={0} />
          <line x1={0} y1={0} x2={0} y2={A.zMax} />
        </g>
        <circle cx={0} cy={0} r={18} fill="rgba(255,200,87,0.09)" stroke="rgba(255,200,87,0.7)" strokeWidth="1.2" />
        <circle cx={0} cy={-58} r={16} fill="rgba(112,214,255,0.09)" stroke="rgba(112,214,255,0.55)" strokeWidth="1" />
        <circle cx={56} cy={0} r={16} fill="rgba(255,181,46,0.09)" stroke="rgba(255,181,46,0.55)" strokeWidth="1" />
        <circle cx={-56} cy={0} r={16} fill="rgba(197,139,255,0.09)" stroke="rgba(197,139,255,0.55)" strokeWidth="1" />
        <circle cx={0} cy={58} r={16} fill="rgba(255,138,58,0.09)" stroke="rgba(255,138,58,0.55)" strokeWidth="1" />
        {OBS.map((o, i) => (
          <rect
            key={`o${i}`}
            x={o.x - o.w / 2}
            y={o.z - o.d / 2}
            width={o.w}
            height={o.d}
            rx={0.8}
            fill={KIND_FILL[o.kind] ?? 'rgba(140,150,180,0.8)'}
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
                  <circle r={4.6} fill={WEAPON_BY_ID[b.weapon].accent} opacity={0.32} />
                  <path
                    d="M0 -6 L4.1 4.1 L0 2 L-4.1 4.1 Z"
                    fill={color}
                    stroke="#0a0e18"
                    strokeWidth="0.7"
                    transform={`rotate(${180 - deg})`}
                  />
                </>
              ) : (
                <circle r={3} fill={color} stroke="#0a0e18" strokeWidth="0.7" />
              )}
            </g>
          );
        })}
        <text x={0} y={A.zMin + 8} textAnchor="middle" fontSize="8" fontWeight="800" fill="rgba(232,240,255,0.85)">
          N
        </text>
      </svg>
      <span className="minimap-tag">MAP</span>
    </div>
  );
}
