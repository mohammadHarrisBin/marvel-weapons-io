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
  }
}
