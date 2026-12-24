import balance from '../../shared/balance.json';
import { WEAPON_BY_ID, type ArenaHud } from '../game/types';

const A = balance.arena;
const OBS = balance.obstacles as { x: number; z: number; w: number; d: number; h: number; kind: string }[];
const W = A.xMax - A.xMin;
const H = A.zMax - A.zMin;

const KIND_FILL: Record<string, string> = {
  wall: 'rgba(158,174,208,0.85)',
  ruin: 'rgba(132,148,184,0.8)',
  pillar: 'rgba(226,190,116,0.9)',
  crate: 'rgba(170,122,78,0.9)',
  crystal: 'rgba(130,222,255,0.92)',
  spire: 'rgba(120,220,255,0.95)',
  forge: 'rgba(255,164,72,0.98)',
};

/** Navigation map: the whole arena, landmarks, pickups, bots, rivals and your own arrow. */
export function Minimap({ hud }: { hud: ArenaHud }): React.ReactElement {
  const blips = [...hud.minimap].sort((a, b) => Number(a.isMe) - Number(b.isMe));
  return (
    <div className="minimap" aria-label="Arena map">
      <svg viewBox={`${A.xMin} ${A.zMin} ${W} ${H}`} role="img" aria-label="Map of the arena">
        <rect x={A.xMin} y={A.zMin} width={W} height={H} fill="rgba(14,22,40,0.94)" />
        <g stroke="rgba(160,186,255,0.14)" strokeWidth="0.9">
          <line x1={0} y1={0} x2={0} y2={A.zMin} />
          <line x1={0} y1={0} x2={A.xMax} y2={0} />
          <line x1={0} y1={0} x2={A.xMin} y2={0} />
          <line x1={0} y1={0} x2={0} y2={A.zMax} />
        </g>
        <circle cx={0} cy={0} r={18} fill="rgba(255,200,87,0.08)" stroke="rgba(255,200,87,0.65)" strokeWidth="1.1" />
        <circle cx={0} cy={-58} r={16} fill="rgba(112,214,255,0.08)" stroke="rgba(112,214,255,0.5)" strokeWidth="1" />
        <circle cx={56} cy={0} r={16} fill="rgba(255,181,46,0.08)" stroke="rgba(255,181,46,0.5)" strokeWidth="1" />
        <circle cx={-56} cy={0} r={16} fill="rgba(197,139,255,0.08)" stroke="rgba(197,139,255,0.5)" strokeWidth="1" />
        <circle cx={0} cy={58} r={16} fill="rgba(255,138,58,0.08)" stroke="rgba(255,138,58,0.5)" strokeWidth="1" />
        {OBS.map((o, i) => (
          <rect
            key={`o${i}`}
            x={o.x - o.w / 2}
            y={o.z - o.d / 2}
            width={o.w}
            height={o.d}
            rx={0.7}
            fill={KIND_FILL[o.kind] ?? 'rgba(140,150,180,0.8)'}
          />
        ))}
        {hud.pickups.map((pk) => (
          <g key={pk.id}>
            <circle cx={pk.x} cy={pk.z} r={3.2} fill="#ffd166" opacity={0.32} />
            <circle cx={pk.x} cy={pk.z} r={1.75} fill="#ffe08a" />
          </g>
        ))}
        {blips.map((b) => {
          if (!b.alive) return null;
          const color = b.isMe ? '#ffd166' : b.bot ? '#ff8a3a' : '#6fd4ff';
          const deg = (b.facing * 180) / Math.PI;
          return (
            <g key={b.id} transform={`translate(${b.x} ${b.z})`}>
              {b.isMe ? (
                <>
                  <circle r={4.2} fill={WEAPON_BY_ID[b.weapon].accent} opacity={0.3} />
                  <path
                    d="M0 -5.6 L3.8 3.8 L0 1.9 L-3.8 3.8 Z"
                    fill={color}
                    stroke="#0a0e18"
                    strokeWidth="0.6"
                    transform={`rotate(${180 - deg})`}
                  />
                </>
              ) : (
                <circle r={2.7} fill={color} stroke="#0a0e18" strokeWidth="0.6" />
              )}
            </g>
          );
        })}
        <text x={0} y={A.zMin + 7.5} textAnchor="middle" fontSize="7.5" fontWeight="800" fill="rgba(226,236,255,0.8)">
          N
        </text>
      </svg>
      <span className="minimap-tag">MAP</span>
    </div>
  );
}
