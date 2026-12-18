import { app } from 'electron'
import { join } from 'path'
import fs from 'fs'

/** Tiny JSON file store with debounced, atomic writes. */
export class JsonStore<T> {
  private file: string
  private timer: NodeJS.Timeout | null = null
  data: T

  constructor(name: string, defaults: T) {
    this.file = join(app.getPath('userData'), `${name}.json`)
    this.data = defaults
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      if (Array.isArray(defaults)) this.data = (Array.isArray(raw) ? raw : defaults) as T
      else if (defaults && typeof defaults === 'object') this.data = { ...defaults, ...raw }
      else this.data = raw
    } catch {
      /* first run or corrupted file: keep defaults */
    }
  }

  set(data: T): void {
    this.data = data
    this.save()
  }

  save(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), 400)
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    try {
      const tmp = this.file + '.tmp'
      fs.writeFileSync(tmp, JSON.stringify(this.data))
      fs.renameSync(tmp, this.file)
    } catch (e) {
      console.error('store write failed', this.file, e)
    }
  }
}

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
  /** Bridges for Tor: none, a built-in type from the Tor bundle, or the user's own lines. */
  torBridges: 'none' | 'obfs4' | 'snowflake' | 'meek' | 'custom'
  torCustomBridges: string
  /** Restart tor automatically if it crashes while a Tor window is open. */
  torAutoReconnect: boolean
  /** Panic Mode: what one press does. */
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

export const defaultSettings: Settings = {
  searchEngine: 'google',
  homepage: 'qou://newtab',
  startup: 'restore',
  theme: 'system',
  accent: '#1a73e8',
  showBookmarksBar: true,
  showHomeButton: true,
  adblock: true,
  suggestions: true,
  tabSleepMinutes: 30,
  forceDarkPages: false,
  smoothScrolling: true,
  askDownloadLocation: false,
  doNotTrack: true,
  compactMode: false,
  verticalTabs: false,
  newTabWallpaper: 'mono',
  showClock: true,
  animations: true,
  readerFont: 'serif',
  readerSize: 19,
  importPrompted: false,
  torBridges: 'none',
  torCustomBridges: '',
  torAutoReconnect: true,
  panicClosePrivate: true,
  panicCloseGhost: true,
  panicRevokeTemporary: true,
  panicStopTor: true,
  panicClearCache: false,
  panicMuteAll: true,
  panicQuit: false,
  httpsOnly: false,
  dohMode: 'system',
  dohProvider: 'cloudflare',
  dohCustom: '',
  duplicateTabs: true,
  customEngines: [],
  styleVersion: 0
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

export interface SessionTab {
  url: string
  title: string
  pinned: boolean
}

export interface WorkspaceSession {
  id: string
  name: string
  color: string
  /** Empty for the window's current workspace: its tabs are WindowSession.tabs. */
  tabs: SessionTab[]
  active: number
}

export interface WindowSession {
  tabs: SessionTab[]
  active: number
  workspaces?: WorkspaceSession[]
  current?: string
}

export interface SessionData {
  windows: WindowSession[]
}

/** Per-site overrides, keyed by hostname without a leading www. Absent = default. */
export interface SiteShields {
  /** false: ad and tracker blocking is off on this site. */
  adblock?: boolean
  /** false: pop-up windows are blocked on this site. */
  popups?: boolean
}

export const stores = {
  settings: null as unknown as JsonStore<Settings>,
  bookmarks: null as unknown as JsonStore<Bookmark[]>,
  history: null as unknown as JsonStore<HistoryEntry[]>,
  session: null as unknown as JsonStore<SessionData>,
  permissions: null as unknown as JsonStore<Record<string, boolean>>,
  shields: null as unknown as JsonStore<Record<string, SiteShields>>,
  /** End time (unix ms) of permission grants that expire, keyed like permissions. */
  permissionExpiry: null as unknown as JsonStore<Record<string, number>>
}

export function initStores(): void {
  stores.settings = new JsonStore<Settings>('settings', defaultSettings)
  // The 2026 refresh: move existing profiles once to the new monochrome New Tab background.
  if ((stores.settings.data.styleVersion ?? 0) < 2) {
    stores.settings.set({ ...stores.settings.data, newTabWallpaper: 'mono', styleVersion: 2 })
  }
  stores.bookmarks = new JsonStore<Bookmark[]>('bookmarks', [])
  stores.history = new JsonStore<HistoryEntry[]>('history', [])
  stores.session = new JsonStore<SessionData>('session', { windows: [] })
  stores.permissions = new JsonStore<Record<string, boolean>>('permissions', {})
  stores.shields = new JsonStore<Record<string, SiteShields>>('site-shields', {})
  stores.permissionExpiry = new JsonStore<Record<string, number>>('permission-expiry', {})
}

export function flushAll(): void {
  Object.values(stores).forEach((s) => s?.flush())
}
