// Line icons (24×24, currentColor), drawn for this site.
import type { ReactNode } from 'react';

function Svg({ children, size = 24, strong }: { children: ReactNode; size?: number; strong?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strong ? 2.1 : 1.7}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}
type P = { size?: number; strong?: boolean };

export const TodayIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
    <path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
    <circle cx="12" cy="15.25" r="2" fill="currentColor" stroke="none" />
  </Svg>
);
export const TvIcon = (p: P) => (
  <Svg {...p}>
    <rect x="2.5" y="6.5" width="19" height="13" rx="2.5" />
    <path d="M8 2.5l4 4 4-4" />
  </Svg>
);
export const TableIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="3.5" width="18" height="17" rx="2.5" />
    <path d="M3 9h18M3 14.5h18M9 3.5v17" />
  </Svg>
);
export const NewsIcon = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="4" width="17" height="16" rx="2" />
    <path d="M7 8.5h10M7 12h4.5M7 15.5h4.5" />
    <rect x="14" y="11.5" width="3" height="4" rx="0.5" />
  </Svg>
);
export const SettingsIcon = (p: P) => (
  <Svg {...p}>
    <path d="M4 7h16M4 12h16M4 17h16" />
    <circle cx="9" cy="7" r="2" fill="var(--color-page)" />
    <circle cx="15" cy="12" r="2" fill="var(--color-page)" />
    <circle cx="8" cy="17" r="2" fill="var(--color-page)" />
  </Svg>
);
/** Points right: "back" in a right-to-left layout. */
export const BackChevron = (p: P) => (
  <Svg {...p} strong>
    <path d="M9 5l7 7-7 7" />
  </Svg>
);
