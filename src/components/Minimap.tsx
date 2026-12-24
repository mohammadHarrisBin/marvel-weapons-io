import balance from '../../shared/balance.json';
import { WEAPON_BY_ID, type ArenaHud } from '../game/types';

const A = balance.arena;
const OBS = balance.obstacles as { x: number; z: number; w: number; d: number; h: number; kind: string }[];
const W = A.xMax - A.xMin;
const H = A.zMax - A.zMin;

const KIND_FILL: Record<string, string> = {
  wall: 'rgba(148,163,196,0.78)',
  ruin: 'rgba(120,136,170,0.72)',
  pillar: 'rgba(214,178,104,0.85)',
  crate: 'rgba(158,112,70,0.85)',
  crystal: 'rgba(120,214,255,0.9)',
  spire: 'rgba(112,214,255,0.92)',
  forge: 'rgba(255,154,60,0.95)',
};

/** Navigation map: arena, landmarks, pickups, bots, rivals and your own arrow. */
export function Minimap({ hud }: { hud: ArenaHud }): React.ReactElement {
  const blips = [...hud.minimap].sort((a, b) => Number(a.isMe) - Number(b.isMe));
  return (
    <div className="minimap" aria-label="Arena map">
      <svg viewBox={`${A.xMin} ${A.zMin} ${W} ${H}`} role="img" aria-label="Map of the arena">
        <rect x={A.xMin} y={A.zMin} width={W} height={H} fill="rgba(6,10,20,0.92)" />
        <g stroke="rgba(160,186,255,0.16)" strokeWidth="0.6">
          <line x1={0} y1={0} x2={0} y2={A.zMin} />
          <line x1={0} y1={0} x2={A.xMax} y2={0} />
          <line x1={0} y1={0} x2={A.xMin} y2={0} />
          <line x1={0} y1={0} x2={0} y2={A.zMax} />
        </g>
        <circle cx={0} cy={0} r={9.4} fill="none" stroke="rgba(255,200,87,0.55)" strokeWidth="0.7" />
        <circle cx={0} cy={-28} r={10} fill="none" stroke="rgba(112,214,255,0.4)" strokeWidth="0.6" />
        <circle cx={27} cy={0} r={10} fill="none" stroke="rgba(255,181,46,0.4)" strokeWidth="0.6" />
        <circle cx={-27} cy={0} r={10} fill="none" stroke="rgba(197,139,255,0.4)" strokeWidth="0.6" />
        <circle cx={0} cy={30} r={10} fill="none" stroke="rgba(255,138,58,0.4)" strokeWidth="0.6" />
        {OBS.map((o, i) => (
          <rect
            key={`o${i}`}
            x={o.x - o.w / 2}
            y={o.z - o.d / 2}
            width={o.w}
            height={o.d}
            rx={0.35}
            fill={KIND_FILL[o.kind] ?? 'rgba(130,140,170,0.72)'}
          />
        ))}
        {hud.pickups.map((pk) => (
          <g key={pk.id}>
            <circle cx={pk.x} cy={pk.z} r={2.0} fill="#ffd166" opacity={0.3} />
            <circle cx={pk.x} cy={pk.z} r={1.1} fill="#ffe08a" />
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
                  <circle r={2.3} fill={WEAPON_BY_ID[b.weapon].accent} opacity={0.28} />
                  <path
                    d="M0 -3.4 L2.3 2.3 L0 1.15 L-2.3 2.3 Z"
                    fill={color}
                    stroke="#0a0e18"
                    strokeWidth="0.35"
                    transform={`rotate(${180 - deg})`}
                  />
                </>
              ) : (
                <circle r={1.65} fill={color} stroke="#0a0e18" strokeWidth="0.35" />
              )}
            </g>
          );
        })}
        <text x={0} y={A.zMin + 4.2} textAnchor="middle" fontSize="4.2" fontWeight="800" fill="rgba(220,232,255,0.72)">
          N
        </text>
      </svg>
      <span className="minimap-tag">MAP</span>
    </div>
  );
}
