import type { WeaponId } from '../game/types';

interface IconProps {
  id: WeaponId;
}

/** Original line icons for each weapon, drawn with inline SVG. */
export function WeaponIcon({ id }: IconProps) {
  const common = {
    viewBox: '0 0 32 32',
    fill: 'none',
    xmlns: 'http://www.w3.org/2000/svg',
    'aria-hidden': true,
    focusable: 'false' as const,
  };

  switch (id) {
    case 'rings':
      return (
        <svg {...common}>
          <circle cx="16" cy="16" r="12" stroke="currentColor" strokeWidth="1.5" opacity="0.3" />
          <circle cx="16" cy="16" r="9" stroke="currentColor" strokeWidth="2" opacity="0.55" />
          <ellipse cx="16" cy="16" rx="8.5" ry="3.4" stroke="currentColor" strokeWidth="2" transform="rotate(-28 16 16)" />
          <ellipse cx="16" cy="16" rx="8.5" ry="3.4" stroke="currentColor" strokeWidth="2" transform="rotate(28 16 16)" opacity="0.8" />
          <circle cx="16" cy="16" r="2.6" fill="currentColor" />
          <circle cx="26.5" cy="6.5" r="1.4" fill="currentColor" opacity="0.8" />
        </svg>
      );
    case 'mjolnir':
      return (
        <svg {...common}>
          <g transform="rotate(-36 16 16)">
            <rect x="6.5" y="4" width="19" height="10.5" rx="2.4" fill="currentColor" />
            <rect x="9" y="4" width="2.2" height="10.5" fill="#0a0e1a" opacity="0.35" />
            <rect x="20.8" y="4" width="2.2" height="10.5" fill="#0a0e1a" opacity="0.35" />
            <path d="M19 5.5l-4.2 4h3.1l-3 4.2" stroke="#0a0e1a" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="13.9" y="14.5" width="4.2" height="14" rx="2.1" fill="currentColor" opacity="0.85" />
            <circle cx="16" cy="29" r="2.2" fill="currentColor" />
          </g>
        </svg>
      );
    case 'shield':
      return (
        <svg {...common}>
          <circle cx="16" cy="16" r="12.5" fill="currentColor" opacity="0.95" />
          <circle cx="16" cy="16" r="9.7" fill="#0b1220" opacity="0.35" />
          <circle cx="16" cy="16" r="9.4" stroke="#eef2f8" strokeWidth="2.2" opacity="0.95" />
          <circle cx="16" cy="16" r="6.3" fill="#0b1220" opacity="0.55" />
          <circle cx="16" cy="16" r="6" stroke="#eef2f8" strokeWidth="1.8" opacity="0.9" />
          <path
            d="M16 10.6l1.35 3.63l3.84.16l-3.04 2.4l1.05 3.8L16 18.44l-3.2 2.15l1.05-3.8l-3.04-2.4l3.84-.16z"
            fill="#eef2f8"
          />
        </svg>
      );
    case 'repulsor':
      return (
        <svg {...common}>
          <circle cx="16" cy="21" r="7.4" stroke="currentColor" strokeWidth="2.2" />
          <circle cx="16" cy="21" r="3.2" fill="currentColor" />
          <path d="M16 10.5V3.5M9.2 12.4L5.6 6.2M22.8 12.4l3.6-6.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M12.2 14.6l1.7-2.6M19.8 14.6l-1.7-2.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" opacity="0.7" />
        </svg>
      );
    case 'gauntlet':
      return (
        <svg {...common}>
          <path d="M9.5 11.5h11.2a4 4 0 0 1 4 4v3.8a7.8 7.8 0 0 1-7.8 7.8h-3.8a3.6 3.6 0 0 1-3.6-3.6z" fill="currentColor" opacity="0.28" stroke="currentColor" strokeWidth="2" />
          <path d="M9.5 14H6.8A2.8 2.8 0 0 0 4 16.8v2.4a4 4 0 0 0 4 4h1.5" stroke="currentColor" strokeWidth="2" />
          <path d="M12.2 11.5V8.8M16.2 11.5V8.2M20.2 11.5V8.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <circle cx="8" cy="24.5" r="2" fill="#b06bff" stroke="#0a0e1a" strokeWidth="0.8" />
          <circle cx="13.5" cy="25.6" r="2" fill="#ff4b4b" stroke="#0a0e1a" strokeWidth="0.8" />
          <circle cx="19" cy="25.6" r="2" fill="#ffb02e" stroke="#0a0e1a" strokeWidth="0.8" />
          <circle cx="24.5" cy="24.5" r="2" fill="#ffe14a" stroke="#0a0e1a" strokeWidth="0.8" />
          <circle cx="11" cy="20.4" r="1.8" fill="#3fa2ff" stroke="#0a0e1a" strokeWidth="0.8" />
          <circle cx="22.2" cy="20.4" r="1.8" fill="#3fe07a" stroke="#0a0e1a" strokeWidth="0.8" />
        </svg>
      );
    case 'sling':
      return (
        <svg {...common}>
          <circle cx="16" cy="16" r="12.3" stroke="currentColor" strokeWidth="2.4" strokeDasharray="46 12" strokeLinecap="round" />
          <circle cx="16" cy="16" r="8.3" stroke="currentColor" strokeWidth="2" strokeDasharray="24 10" strokeLinecap="round" opacity="0.75" transform="rotate(140 16 16)" />
          <circle cx="16" cy="16" r="4.6" stroke="currentColor" strokeWidth="1.8" strokeDasharray="10 6" opacity="0.9" transform="rotate(-40 16 16)" />
          <circle cx="16" cy="16" r="1.9" fill="currentColor" />
          <circle cx="27.3" cy="7.8" r="1.5" fill="currentColor" />
          <circle cx="5.2" cy="24.4" r="1.2" fill="currentColor" opacity="0.8" />
          <circle cx="25.6" cy="25.4" r="1.1" fill="currentColor" opacity="0.7" />
        </svg>
      );
    case 'staff':
      return (
        <svg {...common}>
          <path d="M9 29L23 9" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M17.5 22.5c4-1.5 8.5-5 9-10.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M23 9c1.6-3.2 5.4-4.6 8.6-3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M23 9c-3.2-1.4-4.8-4-4.4-7.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          <path d="M25.4 10l3.8 3.8-3.8 3.8-3.8-3.8z" fill="#3fe0b0" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <circle cx="25.4" cy="13.4" r="6.4" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 3" opacity="0.8" />
          <path d="M7 9h4M9 7v4M27.5 23.5h3.4M29.2 21.8v3.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.9" />
        </svg>
      );
  }
}

/** Small coloured preview illustration for each weapon card on the entry screen. */
export function WeaponArt({ id }: IconProps): React.ReactElement {
  const g = `wa-${id}`;
  const frame = (
    <svg className="weapon-art-svg" viewBox="0 0 120 64" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${g}-bg`} cx="50%" cy="55%" r="65%">
          <stop offset="0%" stopColor={ART[id].glow} stopOpacity="0.55" />
          <stop offset="60%" stopColor={ART[id].glow} stopOpacity="0.12" />
          <stop offset="100%" stopColor="#060b1c" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${g}-gold`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe6a6" />
          <stop offset="45%" stopColor="#e8b355" />
          <stop offset="100%" stopColor="#8a5d1d" />
        </linearGradient>
        <linearGradient id={`${g}-steel`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f1f6ff" />
          <stop offset="50%" stopColor="#a9b8d2" />
          <stop offset="100%" stopColor="#43506e" />
        </linearGradient>
        <linearGradient id={`${g}-red`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e2495a" />
          <stop offset="100%" stopColor="#7a1622" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="120" height="64" fill={`url(#${g}-bg)`} />
      {ART[id].art}
    </svg>
  );
  return frame;
}

const ART: Record<WeaponId, { glow: string; art: React.ReactElement }> = {
  rings: {
    glow: '#ffb52e',
    art: (
      <g fill="none" strokeLinecap="round">
        <circle cx="40" cy="34" r="18" stroke="#ffb52e" strokeOpacity="0.18" strokeWidth="10" />
        <ellipse cx="40" cy="34" rx="19" ry="7.5" stroke="url(#wa-rings-gold)" strokeWidth="4"/>
        <ellipse cx="40" cy="34" rx="19" ry="7.5" stroke="url(#wa-rings-gold)" strokeWidth="4" transform="rotate(52 40 34)" />
        <ellipse cx="40" cy="34" rx="19" ry="7.5" stroke="url(#wa-rings-gold)" strokeWidth="4" transform="rotate(-52 40 34)" />
        <circle cx="40" cy="34" r="5" fill="#ffe6a6" />
        {[0, 1, 2, 3, 4].map((i) => (
          <ellipse key={i} cx={76 + i * 8} cy={20 + i * 6} rx={6 - i * 0.5} ry="2.4" stroke="#ffd36a" strokeWidth="2.2" opacity={0.95 - i * 0.14} transform={`rotate(-24 ${76 + i * 8} ${20 + i * 6})`} />
        ))}
        {[0, 1, 2].map((i) => (
          <circle key={i} cx={70 + i * 14} cy={48 - i * 3} r="1.7" fill="#ffe6a6" opacity="0.9" />
        ))}
      </g>
    ),
  },
  mjolnir: {
    glow: '#70d6ff',
    art: (
      <g>
        <g transform="rotate(-22 58 32)">
          <rect x="26" y="14" width="40" height="26" rx="3" fill="url(#wa-mjolnir-steel)" />
          <rect x="26" y="14" width="6" height="26" rx="2" fill="#3c4763" />
          <rect x="60" y="14" width="6" height="26" rx="2" fill="#3c4763" />
          <rect x="35" y="21" width="22" height="3.4" rx="1.7" fill="#9fe8ff" />
          <rect x="43.5" y="16" width="5" height="22" rx="1.4" fill="#9fe8ff" opacity="0.9" />
          <rect x="49" y="42" width="9" height="16" rx="3" fill="url(#wa-mjolnir-gold)" />
          <rect x="44" y="40" width="19" height="5" rx="2" fill="#e8b355" />
          {[46, 49.5, 53].map((y) => (
            <rect key={y} x="49" y={y} width="9" height="1.6" fill="#7a4a18" opacity="0.7" />
          ))}
        </g>
        <path d="M84 8l-7 14h8l-10 18 4-15h-7l9-17z" fill="#bff1ff" />
        <path d="M96 26l-4 8h4l-5 11 2-9h-4l5-10z" fill="#7fdcff" opacity="0.85" />
      </g>
    ),
  },
  shield: {
    glow: '#5da9ff',
    art: (
      <g>
        <circle cx="58" cy="32" r="24" fill="url(#wa-shield-red)" />
        <circle cx="58" cy="32" r="24" fill="none" stroke="#dbe3f2" strokeWidth="3" />
        <circle cx="58" cy="32" r="17.5" fill="#eef0f5" />
        <circle cx="58" cy="32" r="12.5" fill="url(#wa-shield-steel)" />
        <circle cx="58" cy="32" r="12.5" fill="none" stroke="#e8b355" strokeWidth="2.4" />
        <path d="M58 21l3 8.4 8.8.3-7 5.5 2.4 8.6L58 39l-7.2 4.8 2.4-8.6-7-5.5 8.8-.3z" fill="#f8f5ec" stroke="#8a6a24" strokeWidth="1.2" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const a = (i / 8) * Math.PI * 2;
          return <circle key={i} cx={58 + Math.cos(a) * 20.9} cy={32 + Math.sin(a) * 20.9} r="1.5" fill="#ffe6a6" />;
        })}
        <path d="M92 18c7 4 10 12 8 20" fill="none" stroke="#8fc7ff" strokeWidth="2.4" strokeLinecap="round" opacity="0.8" />
        <path d="M101 26l3 7-6-2" fill="none" stroke="#8fc7ff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" opacity="0.8" />
      </g>
    ),
  },
  repulsor: {
    glow: '#58e6ff',
    art: (
      <g>
        <g transform="rotate(-18 50 36)">
          <rect x="22" y="26" width="36" height="22" rx="8" fill="url(#wa-repulsor-red)" />
          <rect x="24" y="29" width="32" height="5" rx="2.5" fill="#ffd071" />
          <rect x="50" y="26" width="7" height="22" rx="2" fill="url(#wa-repulsor-gold)" />
          <rect x="30" y="38" width="20" height="3" rx="1.5" fill="#bff4ff" />
          <circle cx="70" cy="37" r="11" fill="#f1f6ff" />
          <circle cx="70" cy="37" r="7.5" fill="#e8b355" />
          <circle cx="70" cy="37" r="5" fill="#c8f8ff" />
          <circle cx="70" cy="37" r="2.4" fill="#ffffff" />
        </g>
        <path d="M84 37h30M84 31l26-7M84 43l26 7" stroke="#8feaff" strokeWidth="2.6" strokeLinecap="round" opacity="0.85" />
        <circle cx="88" cy="37" r="9" fill="#58e6ff" opacity="0.22" />
      </g>
    ),
  },
  gauntlet: {
    glow: '#c58bff',
    art: (
      <g>
        <g transform="rotate(8 56 32)">
          <rect x="30" y="30" width="30" height="24" rx="6" fill="url(#wa-gauntlet-gold)" />
          <rect x="36" y="8" width="46" height="34" rx="9" fill="url(#wa-gauntlet-gold)" />
          <rect x="38" y="10" width="42" height="6" rx="3" fill="#ffe9b4" opacity="0.7" />
          {[0, 1, 2, 3].map((i) => (
            <rect key={i} x={40 + i * 10} y="4" width="8" height="16" rx="3.5" fill="url(#wa-gauntlet-gold)" />
          ))}
          <rect x="70" y="30" width="14" height="10" rx="4" fill="#b9822f" transform="rotate(-18 70 30)" />
          <circle cx="44" cy="21" r="4.2" fill="#b06bff" />
          <circle cx="55" cy="17" r="4.2" fill="#3fa2ff" />
          <circle cx="67" cy="18" r="4.2" fill="#ff4b4b" />
          <circle cx="78" cy="24" r="4" fill="#ffb02e" />
          <circle cx="50" cy="31" r="4" fill="#3fe07a" />
          <circle cx="64" cy="32" r="4" fill="#ffe14a" />
          <circle cx="44" cy="21" r="7" fill="#b06bff" opacity="0.25" />
          <circle cx="67" cy="18" r="7" fill="#ff4b4b" opacity="0.25" />
        </g>
      </g>
    ),
  },
  sling: {
    glow: '#ff8a3a',
    art: (
      <g>
        <circle cx="58" cy="32" r="23" fill="none" stroke="#ff8a3a" strokeWidth="4" opacity="0.35" />
        <circle cx="58" cy="32" r="22" fill="none" stroke="url(#wa-sling-gold)" strokeWidth="5" />
        <circle cx="58" cy="32" r="15" fill="none" stroke="#ffd889" strokeWidth="2.4" strokeDasharray="14 6" />
        <circle cx="58" cy="32" r="8" fill="none" stroke="#ffb347" strokeWidth="2.6" strokeDasharray="8 5" transform="rotate(30 58 32)" />
        <circle cx="58" cy="32" r="4" fill="#ffe6a6" />
        <path d="M58 32c6-9 18-6 11 5-5 8-17 5-14-5z" fill="#ff7a1f" opacity="0.55" />
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const a = (i / 6) * Math.PI * 2 + 0.5;
          return <circle key={i} cx={58 + Math.cos(a) * 29} cy={32 + Math.sin(a) * 26} r={1.8} fill="#ffe2a0" opacity="0.9" />;
        })}
        <path d="M92 14l-3 6 5 2-4 7" fill="none" stroke="#ffb347" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M20 46l4-5 2 5 5 1-5 3" fill="none" stroke="#ff9a3c" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    ),
  },
  staff: {
    glow: '#4de3a8',
    art: (
      <g>
        <ellipse cx="60" cy="52" rx="34" ry="7" fill="none" stroke="#4de3a8" strokeWidth="2" opacity="0.65" />
        <ellipse cx="60" cy="52" rx="22" ry="4.4" fill="none" stroke="#8fffe0" strokeWidth="1.4" strokeDasharray="6 4" opacity="0.8" />
        <path d="M46 58L68 6" stroke="url(#wa-staff-gold)" strokeWidth="4.6" strokeLinecap="round" />
        <path d="M50 50l14-32" stroke="#2a1c12" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" />
        <path d="M63 15c5-10 16-12 23-6" fill="none" stroke="url(#wa-staff-gold)" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M68 6c-4-8-1-13 4-15" fill="none" stroke="url(#wa-staff-gold)" strokeWidth="3" strokeLinecap="round" />
        <path d="M68 6c7-3 12-1 15 4" fill="none" stroke="url(#wa-staff-gold)" strokeWidth="3" strokeLinecap="round" />
        <circle cx="69" cy="9" r="12" fill="#4de3a8" opacity="0.22" />
        <path d="M69 1l5.4 8-5.4 8-5.4-8z" fill="#7dffd8" stroke="#eafff7" strokeWidth="1.2" />
        <path d="M72 3l3 5-3 5" fill="#2fe0a8" opacity="0.8" />
        <path d="M50 28l2.4-3 2.4 3-2.4 2.2z" fill="#ffe6a6" />
        <path d="M30 18h4M32 16v4M88 30h4M90 28v4M78 46h3.4M79.7 44.3v3.4" stroke="#b6ffe8" strokeWidth="2" strokeLinecap="round" />
        <path d="M34 40l4-5 2 5 5 1-5 3" fill="none" stroke="#4de3a8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
      </g>
    ),
  },
};

export function ShareIcon({ size = 16 }: { size?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="2.6" />
      <circle cx="6" cy="12" r="2.6" />
      <circle cx="18" cy="19" r="2.6" />
      <path d="M8.4 10.8l7.2-4.2M8.4 13.2l7.2 4.2" />
    </svg>
  );
}

export function CopyIcon({ size = 16 }: { size?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="8" y="8" width="11" height="12" rx="2.2" />
      <path d="M16 8V6.2A2.2 2.2 0 0 0 13.8 4H6.2A2.2 2.2 0 0 0 4 6.2v8.6A2.2 2.2 0 0 0 6.2 17H8" />
    </svg>
  );
}

export function CheckIcon({ size = 16 }: { size?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7" />
    </svg>
  );
}

export function SoundIcon({ muted, size = 18 }: { muted: boolean; size?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 9.5h3.4L12 5.6v12.8l-4.6-3.9H4z" fill="currentColor" fillOpacity="0.2" />
      {muted ? (
        <path d="M16 9.5l5 5M21 9.5l-5 5" />
      ) : (
        <>
          <path d="M15.6 9a4.4 4.4 0 0 1 0 6" />
          <path d="M18.4 6.6a8 8 0 0 1 0 10.8" opacity="0.75" />
        </>
      )}
    </svg>
  );
}

export function HelpIcon({ size = 18 }: { size?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.4a2.5 2.5 0 1 1 3.7 2.2c-.9.5-1.3 1-1.3 1.9" />
      <circle cx="12" cy="16.8" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ChevronIcon({ open, size = 16 }: { open: boolean; size?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>
      <path d="M6 9.5l6 6 6-6" />
    </svg>
  );
}

export function TrophyIcon({ size = 14 }: { size?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="currentColor">
      <path d="M7 4h10v2h2.5a1 1 0 0 1 1 1c0 2.6-1.9 4.7-4.4 5.1A5.2 5.2 0 0 1 13 14.8V17h3v2H8v-2h3v-2.2a5.2 5.2 0 0 1-3.1-2.7C5.4 11.7 3.5 9.6 3.5 7a1 1 0 0 1 1-1H7zm0 2H5.6c.2 1.4 1.1 2.5 2.4 3-.2-.9-.4-1.9-.4-3zm10 0c0 1.1-.2 2.1-.4 3 1.3-.5 2.2-1.6 2.4-3z" />
    </svg>
  );
}
