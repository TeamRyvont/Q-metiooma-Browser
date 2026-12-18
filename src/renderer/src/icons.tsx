import { QOU_BLADE, QOU_GREEN } from './blade'

/**
 * Modern stroke icon set (24px grid, 1.75 stroke, round joins) — the same
 * visual language as Lucide, so the chrome reads as current rather than
 * like the old filled Material glyphs.
 */
const icons = {
  back: ['M19 12H5', 'm12 19-7-7 7-7'],
  forward: ['M5 12h14', 'm12 5 7 7-7 7'],
  reload: ['M21 12a9 9 0 1 1-2.6-6.4L21 8', 'M21 3v5h-5'],
  close: ['M18 6 6 18', 'm6 6 12 12'],
  home: ['m3 9.5 9-7 9 7V20a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M9.5 22v-7h5v7'],
  star: ['m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.9-5.4 2.9 1-6L3.2 9.4l6.1-.9z'],
  starFilled: ['m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.9-5.4 2.9 1-6L3.2 9.4l6.1-.9z'],
  download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm7 10 5 5 5-5', 'M12 15V3'],
  more: ['M12 5h.01', 'M12 12h.01', 'M12 19h.01'],
  add: ['M12 5v14', 'M5 12h14'],
  remove: ['M5 12h14'],
  lock: ['M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z', 'M7.5 11V7a4.5 4.5 0 0 1 9 0v4'],
  tune: ['M21 5h-7', 'M10 5H3', 'M21 12h-9', 'M8 12H3', 'M21 19h-5', 'M12 19H3', 'M14 3v4', 'M8 10v4', 'M16 17v4'],
  info: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 16v-4', 'M12 8h.01'],
  ghost: ['M9 10h.01', 'M15 10h.01', 'M12 2a8 8 0 0 0-8 8v12l3-3 2.5 3 2.5-3 2.5 3 2.5-3 3 3V10a8 8 0 0 0-8-8z'],
  warning: ['M10.3 4.2 2.6 17.6A2 2 0 0 0 4.3 20.6h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z', 'M12 9v4', 'M12 17h.01'],
  search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'm21 21-4.3-4.3'],
  shield: ['M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z', 'm9 12 2 2 4-4'],
  history: ['M3 12a9 9 0 1 0 2.6-6.4L3 8', 'M3 3v5h5', 'M12 7v5l3.5 2'],
  settings: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19.4 14.6a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5v.2a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1h.2a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z'],
  bookmark: ['m19 21-7-4.2L5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z'],
  globe: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M2.5 9h19', 'M2.5 15h19', 'M12 2.2a15 15 0 0 1 0 19.6', 'M12 2.2a15 15 0 0 0 0 19.6'],
  volume: ['M11 5.2a.8.8 0 0 0-1.3-.6L6.2 8H4a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.2l3.5 3.4a.8.8 0 0 0 1.3-.6z', 'M16 9.5a4 4 0 0 1 0 5', 'M18.8 6.5a8 8 0 0 1 0 11'],
  volumeOff: ['M11 5.2a.8.8 0 0 0-1.3-.6L6.2 8H4a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.2l3.5 3.4a.8.8 0 0 0 1.3-.6z', 'm16 9 5 6', 'm21 9-5 6'],
  pin: ['M12 17v5', 'M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.7l-1.8-.9a2 2 0 0 1-1.1-1.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z'],
  split: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M12 3v18'],
  camera: ['M14.5 4h-5L7.2 6.8H4a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8.8a2 2 0 0 0-2-2h-3.2z', 'M12 16.5a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6z'],
  moon: ['M12 3a6.4 6.4 0 0 0 9 9 9 9 0 1 1-9-9z'],
  print: ['M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2', 'M6 9V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v5', 'M7 14h10v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z'],
  code: ['m16 18 6-6-6-6', 'm8 6-6 6 6 6'],
  incognito: ['M4 7a2 2 0 0 0-2 2v3a5 5 0 0 0 5 5 7.6 7.6 0 0 1 5 2 7.6 7.6 0 0 1 5-2 5 5 0 0 0 5-5V9a2 2 0 0 0-2-2h-2.6a7.6 7.6 0 0 0-5.4 2 7.6 7.6 0 0 0-5.4-2z', 'M6.5 11.5c1.2 0 2 .4 2.5 1.5', 'M17.5 11.5c-1.2 0-2 .4-2.5 1.5'],
  fullscreen: ['M8 3H5a2 2 0 0 0-2 2v3', 'M21 8V5a2 2 0 0 0-2-2h-3', 'M3 16v3a2 2 0 0 0 2 2h3', 'M16 21h3a2 2 0 0 0 2-2v-3'],
  window: ['M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M2 9h20', 'M6 6.5h.01', 'M9.5 6.5h.01'],
  folder: ['M20 20a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-7.1a2 2 0 0 1-1.7-.9l-.8-1.2a2 2 0 0 0-1.7-.9H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2z'],
  pause: ['M7 4.5h3v15H7z', 'M14 4.5h3v15h-3z'],
  play: ['M7 4.3a.7.7 0 0 1 1.1-.6l10.3 7.1a.7.7 0 0 1 0 1.2L8.1 19.1a.7.7 0 0 1-1.1-.6z'],
  trash: ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8.5 6V4.5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2V6', 'M10 11v6', 'M14 11v6'],
  up: ['m18 15-6-6-6 6'],
  down: ['m6 9 6 6 6-6'],
  bolt: ['M4 14a1 1 0 0 1-.8-1.6l9.9-10.2a.5.5 0 0 1 .9.5l-1.9 6a1 1 0 0 0 .9 1.3h7a1 1 0 0 1 .8 1.6l-9.9 10.2a.5.5 0 0 1-.9-.5l1.9-6a1 1 0 0 0-.9-1.3z'],
  apps: ['M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M15 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M4 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z', 'M15 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z'],
  openNew: ['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'],
  check: ['M20 6 9 17l-5-5'],
  tabs: ['M3 5h7.5l2 3H21a1 1 0 0 1 1 1v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1z'],
  sidebar: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M9 3v18'],
  sleep: ['M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10z', 'M2 21c0-3 1.9-5.4 5.1-6C9.5 14.5 12 13 13 12'],
  translate: ['m5 8 6 6', 'm4 14 6-6 2-3', 'M2 5h12', 'M7 2h1', 'm22 22-5-10-5 10', 'M14 18h6'],
  copy: ['M11 9h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
  palette: ['M12 22a10 10 0 1 1 10-10 4 4 0 0 1-4 4h-2a2 2 0 0 0-1.6 3.2l.2.3A2 2 0 0 1 12 22z', 'M7.5 10.5h.01', 'M10.5 7h.01', 'M15 7.5h.01', 'M17 11h.01'],
  pdf: ['M15 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M9 13h6', 'M9 17h4'],
  exit: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'm16 17 5-5-5-5', 'M21 12H9'],
  keyboard: ['M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', 'M6 9h.01', 'M10 9h.01', 'M14 9h.01', 'M18 9h.01', 'M6 13h.01', 'M18 13h.01', 'M9 16h6'],
  reader: ['M12 7v14', 'M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z'],
  layers: ['M12.8 2.2a2 2 0 0 0-1.6 0L2.6 6.1a1 1 0 0 0 0 1.8l8.6 3.9a2 2 0 0 0 1.6 0l8.6-3.9a1 1 0 0 0 0-1.8z', 'M2 12a1 1 0 0 0 .6.9l8.6 3.9a2 2 0 0 0 1.6 0l8.6-3.9A1 1 0 0 0 22 12', 'M2 17a1 1 0 0 0 .6.9l8.6 3.9a2 2 0 0 0 1.6 0l8.6-3.9A1 1 0 0 0 22 17'],
  import: ['M12 3v12', 'm8 11 4 4 4-4', 'M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4'],
  edit: ['M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8L2 21.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5z', 'm15 5 4 4'],
  shieldOff: ['m2 2 20 20', 'M5 5a1 1 0 0 0-1 1v7c0 5 3.5 7.5 7.7 8.9a1 1 0 0 0 .6 0c2.4-.8 4.5-2 5.9-3.7', 'M9.3 3.7a12.3 12.3 0 0 0 1.9-1.4 1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1v7a9.8 9.8 0 0 1-.1 1.3'],
  text: ['M12 4v16', 'M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2', 'M9 20h6'],
  onion: ['M12 3c-1 2-2.5 3-4.5 4.5A7.5 7.5 0 0 0 12 21a7.5 7.5 0 0 0 4.5-13.5C14.5 6 13 5 12 3z', 'M12 8.5c-1.5 1-3 2.3-3 5.2a3 3 0 0 0 6 0c0-2.9-1.5-4.2-3-5.2z', 'M12 13v1']
} satisfies Record<string, string[]>

export type IconName = keyof typeof icons

/** Icons drawn solid rather than outlined. */
const FILLED = new Set<IconName>(['starFilled', 'play', 'pause'])

export function Icon({ name, size = 20, className, style, strokeWidth }: { name: IconName; size?: number; className?: string; style?: React.CSSProperties; strokeWidth?: number }): React.JSX.Element {
  const filled = FILLED.has(name)
  return (
    <svg
      className={className}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={strokeWidth ?? (filled ? 1.2 : 1.75)}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  )
}

const SWIRL = [0, 60, 120, 180, 240, 300]

/**
 * The Q-metiooma Browser mark: six aperture blades spiralling into a dark core.
 * `plate` draws the rounded dark backdrop (app-icon look); without it the
 * blades sit on whatever is behind them.
 */
export function QouLogo({ size = 64, plate = true, color = QOU_GREEN, spin = false }: { size?: number; plate?: boolean; color?: string; spin?: boolean }): React.JSX.Element {
  return (
    <svg className={`qou-mark ${spin ? 'spin' : ''}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      {plate && <rect x="2" y="2" width="96" height="96" rx="24" fill="#121318" />}
      <g fill={color}>
        {SWIRL.map((deg) => (
          <path key={deg} d={QOU_BLADE} transform={`rotate(${deg} 50 50)`} />
        ))}
      </g>
    </svg>
  )
}
