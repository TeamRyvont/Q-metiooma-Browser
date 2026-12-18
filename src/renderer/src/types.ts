export interface CustomEngine {
  id: string
  name: string
  /** Typed before a query in the address bar: "w cats" searches this engine. */
  keyword: string
  /** Search URL with %s where the query goes. */
  url: string
}

export interface Settings {
  /** A built-in engine, or 'custom:<id>' for one of customEngines. */
  searchEngine: string
  homepage: string
  startup: 'restore' | 'newtab'
  theme: 'system' | 'light' | 'dark'
  accent: string
  showBookmarksBar: boolean
  showHomeButton: boolean
  adblock: boolean
  suggestions: boolean
  tabSleepMinutes: number
  forceDarkPages: boolean
  smoothScrolling: boolean
  askDownloadLocation: boolean
  doNotTrack: boolean
  compactMode: boolean
  verticalTabs: boolean
  newTabWallpaper: 'mono' | 'aurora' | 'sunset' | 'ocean' | 'plain'
  showClock: boolean
  animations: boolean
  readerFont: 'sans' | 'serif'
  readerSize: number
  importPrompted: boolean
  torBridges: 'none' | 'obfs4' | 'snowflake' | 'meek' | 'custom'
  torCustomBridges: string
  torAutoReconnect: boolean
  panicClosePrivate: boolean
  panicCloseGhost: boolean
  panicRevokeTemporary: boolean
  panicStopTor: boolean
  panicClearCache: boolean
  panicMuteAll: boolean
  panicQuit: boolean
  /** Load sites over https; plain http only after you choose to continue. */
  httpsOnly: boolean
  /** DNS-over-HTTPS: system = leave it to the OS; automatic = DoH with fallback; secure = DoH only. */
  dohMode: 'system' | 'automatic' | 'secure'
  dohProvider: 'cloudflare' | 'google' | 'quad9' | 'custom'
  dohCustom: string
  /** Offer to switch to a tab that already shows the page being opened. */
  duplicateTabs: boolean
  customEngines: CustomEngine[]
  /** Which look the profile was last moved to (2 = iOS-style refresh). */
  styleVersion: number
}

export type TorState = 'off' | 'starting' | 'bootstrapping' | 'ready' | 'stopping' | 'error'

export interface TorStatus {
  state: TorState
  progress: number
  summary: string
  error: string
  version: string
  socks: string
  bridges: Settings['torBridges']
  killSwitch: boolean
  circuits: boolean
  available: boolean
  restarts: number
  lastIdentity: number
}

export interface TorRelay {
  fingerprint: string
  nickname: string
  ip: string
  country: string
  bridge: boolean
}

export interface TorCircuit {
  id: string
  purpose: string
  built: number
  relays: TorRelay[]
  targets: string[]
}

export interface TorLog {
  t: number
  level: string
  msg: string
}

/** Per-site overrides, keyed by hostname without a leading www. Absent = default (on). */
export interface SiteShields {
  adblock?: boolean
  popups?: boolean
}

/** An article extracted for reader mode. `html` is already sanitized. */
export interface ReaderDoc {
  url: string
  title: string
  byline?: string
  siteName?: string
  html: string
  minutes: number
}

/** A browser profile found on this machine that bookmarks and history can be imported from. */
export interface ImportSource {
  id: string
  browser: string
  profile: string
  kind: 'chromium' | 'firefox'
  bookmarks: boolean
  history: boolean
}

export interface WorkspaceMeta {
  id: string
  name: string
  color: string
}

/** A workspace that is not on screen: its tabs are parked (asleep) until you switch back. */
export interface ParkedWorkspace {
  tabs: Tab[]
  activeId: string
}

export interface Bookmark {
  id: string
  url: string
  title: string
  favicon?: string
  created: number
}

export interface HistoryEntry {
  url: string
  title: string
  favicon?: string
  visits: number
  lastVisit: number
}

export interface DownloadInfo {
  id: number
  filename: string
  url: string
  path: string
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted'
  paused: boolean
  received: number
  total: number
  speed: number
  started: number
}

export interface Tab {
  id: string
  seq: number
  url: string
  webUrl: string
  hasWeb: boolean
  title: string
  favicon?: string
  loading: boolean
  canBack: boolean
  canFwd: boolean
  pinned: boolean
  muted: boolean
  audible: boolean
  sleeping: boolean
  lastActive: number
  zoom: number
  blocked: number
  wcId?: number
  error?: { code: number; desc: string; url: string }
  crashed?: boolean
  closing?: boolean
  fromInternal?: string
  group?: string
  openerId?: string
  reader?: ReaderDoc
  /** Q-Ghost: the tab's own throwaway partition. Never saved, never in history. */
  ghost?: string
  /** HTTPS-only: the site failed over https; this is its plain http address. */
  httpsFallback?: string
}

export interface Toast {
  id: number
  text: string
  actionLabel?: string
  action?: () => void
}

export interface UiState {
  menu: boolean
  downloads: boolean
  palette: boolean
  find: boolean
  findText: string
  findResult: { active: number; total: number }
  siteInfo: boolean
  shields: boolean
  workspaces: boolean
  fullscreen: boolean
  htmlFullscreen: boolean
  focusOmnibox: number
  toast: Toast | null
  statusUrl: string
  maximized: boolean
  windowFocused: boolean
}

export interface InitInfo {
  incognito: boolean
  tor: boolean
  platform: string
  version: string
  chrome: string
  electron: string
  partition: string
  /** Portable mode: the folder that holds all profile data; null otherwise. */
  portable: string | null
}

export interface ClosedTab {
  url: string
  title: string
  pinned: boolean
  index: number
}

export interface State {
  tabs: Tab[]
  activeId: string
  split: { a: string; b: string } | null
  closed: ClosedTab[]
  settings: Settings
  bookmarks: Bookmark[]
  downloads: DownloadInfo[]
  ui: UiState
  init: InitInfo
  workspaces: WorkspaceMeta[]
  wsId: string
  parked: Record<string, ParkedWorkspace>
  shields: Record<string, SiteShields>
  tor: TorStatus
  /** A Tor window holds its pages back until tor has connected once. */
  torSeenReady: boolean
}

declare global {
  interface Window {
    qou: {
      invoke: (channel: string, ...args: unknown[]) => Promise<any>
      on: (channel: string, cb: (...args: any[]) => void) => () => void
    }
  }
}
