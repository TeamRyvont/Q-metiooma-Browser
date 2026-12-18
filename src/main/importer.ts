import { app } from 'electron'
import { join } from 'path'
import os from 'os'
import fs from 'fs'
import { DatabaseSync } from 'node:sqlite'
import type { Bookmark, HistoryEntry } from './store'

/**
 * Imports bookmarks and history from other browsers installed on this machine.
 * Reads only: each source database is copied to a temp folder first, because the
 * browser that owns it may be running and holding a lock on it.
 */

export interface ImportSource {
  id: string
  browser: string
  profile: string
  kind: 'chromium' | 'firefox'
  dir: string
  bookmarks: boolean
  history: boolean
}

export interface ImportResult {
  bookmarks: Bookmark[]
  history: HistoryEntry[]
}

const HISTORY_LIMIT = 5000
const home = os.homedir()
const isWin = process.platform === 'win32'
const isMac = process.platform === 'darwin'

function chromiumRoots(): { browser: string; dir: string; single?: boolean }[] {
  if (isWin) {
    const local = process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local')
    const roaming = process.env.APPDATA ?? join(home, 'AppData', 'Roaming')
    return [
      { browser: 'Google Chrome', dir: join(local, 'Google', 'Chrome', 'User Data') },
      { browser: 'Microsoft Edge', dir: join(local, 'Microsoft', 'Edge', 'User Data') },
      { browser: 'Brave', dir: join(local, 'BraveSoftware', 'Brave-Browser', 'User Data') },
      { browser: 'Vivaldi', dir: join(local, 'Vivaldi', 'User Data') },
      { browser: 'Chromium', dir: join(local, 'Chromium', 'User Data') },
      { browser: 'Opera', dir: join(roaming, 'Opera Software', 'Opera Stable'), single: true }
    ]
  }
  if (isMac) {
    const support = join(home, 'Library', 'Application Support')
    return [
      { browser: 'Google Chrome', dir: join(support, 'Google', 'Chrome') },
      { browser: 'Microsoft Edge', dir: join(support, 'Microsoft Edge') },
      { browser: 'Brave', dir: join(support, 'BraveSoftware', 'Brave-Browser') },
      { browser: 'Vivaldi', dir: join(support, 'Vivaldi') },
      { browser: 'Chromium', dir: join(support, 'Chromium') },
      { browser: 'Opera', dir: join(support, 'com.operasoftware.Opera'), single: true }
    ]
  }
  const config = process.env.XDG_CONFIG_HOME ?? join(home, '.config')
  return [
    { browser: 'Google Chrome', dir: join(config, 'google-chrome') },
    { browser: 'Microsoft Edge', dir: join(config, 'microsoft-edge') },
    { browser: 'Brave', dir: join(config, 'BraveSoftware', 'Brave-Browser') },
    { browser: 'Vivaldi', dir: join(config, 'vivaldi') },
    { browser: 'Chromium', dir: join(config, 'chromium') },
    { browser: 'Opera', dir: join(config, 'opera'), single: true }
  ]
}

function firefoxRoots(): string[] {
  if (isWin) return [join(process.env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'Mozilla', 'Firefox')]
  if (isMac) return [join(home, 'Library', 'Application Support', 'Firefox')]
  return [join(home, '.mozilla', 'firefox'), join(home, 'snap', 'firefox', 'common', '.mozilla', 'firefox')]
}

function readJson(file: string): any {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function chromiumSources(): ImportSource[] {
  const out: ImportSource[] = []
  for (const root of chromiumRoots()) {
    if (!fs.existsSync(root.dir)) continue
    let profiles: [string, string][] = []
    if (root.single) {
      profiles = [['', 'Default']]
    } else {
      const cache = readJson(join(root.dir, 'Local State'))?.profile?.info_cache
      if (cache && typeof cache === 'object') {
        profiles = Object.entries(cache).map(([dir, info]) => [dir, String((info as { name?: string })?.name || dir)])
      } else {
        try {
          profiles = fs.readdirSync(root.dir).filter((d) => d === 'Default' || /^Profile \d+$/.test(d)).map((d) => [d, d])
        } catch {
          profiles = []
        }
      }
    }
    for (const [sub, name] of profiles) {
      const dir = join(root.dir, sub)
      const bookmarks = fs.existsSync(join(dir, 'Bookmarks'))
      const history = fs.existsSync(join(dir, 'History'))
      if (!bookmarks && !history) continue
      out.push({ id: `chromium:${dir}`, browser: root.browser, profile: name, kind: 'chromium', dir, bookmarks, history })
    }
  }
  return out
}

function firefoxSources(): ImportSource[] {
  const out: ImportSource[] = []
  for (const root of firefoxRoots()) {
    let ini = ''
    try {
      ini = fs.readFileSync(join(root, 'profiles.ini'), 'utf8')
    } catch {
      continue
    }
    for (const block of ini.split(/^\[/m)) {
      if (!/^Profile\d+\]/.test(block)) continue
      const get = (k: string): string => new RegExp(`^${k}=(.*)$`, 'm').exec(block)?.[1]?.trim() ?? ''
      const rel = get('IsRelative') !== '0'
      const path = get('Path')
      if (!path) continue
      const dir = rel ? join(root, ...path.split('/')) : path
      if (!fs.existsSync(join(dir, 'places.sqlite'))) continue
      out.push({ id: `firefox:${dir}`, browser: 'Firefox', profile: get('Name') || path, kind: 'firefox', dir, bookmarks: true, history: true })
    }
  }
  return out
}

export function detectSources(): ImportSource[] {
  return [...chromiumSources(), ...firefoxSources()]
}

/** Copies a SQLite database (and its WAL/journal) somewhere we can open it while the owner runs. */
function withDbCopy<T>(file: string, read: (db: DatabaseSync) => T): T {
  const tmp = fs.mkdtempSync(join(app.getPath('temp'), 'qm-import-'))
  const copy = join(tmp, 'db.sqlite')
  try {
    try {
      fs.copyFileSync(file, copy)
      for (const ext of ['-wal', '-journal']) if (fs.existsSync(file + ext)) fs.copyFileSync(file + ext, copy + ext)
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (code === 'EBUSY' || code === 'EPERM' || code === 'EACCES') throw new Error('The other browser has its data locked. Close it and try again.')
      throw e
    }
    const db = new DatabaseSync(copy)
    try {
      return read(db)
    } finally {
      db.close()
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

const isWeb = (url: unknown): url is string => typeof url === 'string' && /^https?:\/\//i.test(url)
const uid = (): string => Math.random().toString(36).slice(2)
/**
 * Chromium stores times as microseconds since 1601-01-01 UTC. Those exceed
 * 2^53, so SQLite rows are read as BigInt and divided before leaving BigInt.
 */
const fromWebkitTime = (t: unknown): number => {
  try {
    const us = typeof t === 'bigint' ? t : BigInt(String(t))
    return us > 0n ? Number(us / 1000n) - 11644473600000 : Date.now()
  } catch {
    return Date.now()
  }
}
/** Firefox stores times as microseconds since the Unix epoch. */
const fromPrTime = (t: unknown): number => {
  const n = Number(t)
  return n > 0 ? Math.round(n / 1000) : Date.now()
}

interface ChromiumNode {
  type?: string
  name?: string
  url?: string
  date_added?: string
  children?: ChromiumNode[]
}

function chromiumBookmarks(dir: string): Bookmark[] {
  const roots = readJson(join(dir, 'Bookmarks'))?.roots
  if (!roots) return []
  const out: Bookmark[] = []
  const walk = (n: ChromiumNode | undefined): void => {
    if (!n) return
    if (n.type === 'url' && isWeb(n.url)) out.push({ id: uid(), url: n.url, title: n.name || n.url, created: fromWebkitTime(n.date_added) })
    n.children?.forEach(walk)
  }
  // Bookmarks-bar items first, the way they appear in the other browser.
  walk(roots.bookmark_bar)
  walk(roots.other)
  walk(roots.synced)
  return out
}

function chromiumHistory(dir: string): HistoryEntry[] {
  return withDbCopy(join(dir, 'History'), (db) => {
    const stmt = db.prepare('SELECT url, title, visit_count, last_visit_time FROM urls WHERE hidden = 0 ORDER BY last_visit_time DESC LIMIT ?')
    stmt.setReadBigInts(true)
    return stmt
      .all(HISTORY_LIMIT)
      .filter((r) => isWeb(r.url))
      .map((r) => ({ url: String(r.url), title: String(r.title || r.url), visits: Math.max(1, Number(r.visit_count) || 1), lastVisit: fromWebkitTime(r.last_visit_time) }))
  })
}

function firefoxBookmarks(dir: string): Bookmark[] {
  return withDbCopy(join(dir, 'places.sqlite'), (db) =>
    db
      .prepare('SELECT p.url AS url, b.title AS title, b.dateAdded AS added FROM moz_bookmarks b JOIN moz_places p ON b.fk = p.id WHERE b.type = 1 ORDER BY b.parent, b.position')
      .all()
      .filter((r) => isWeb(r.url))
      .map((r) => ({ id: uid(), url: String(r.url), title: String(r.title || r.url), created: fromPrTime(r.added) }))
  )
}

function firefoxHistory(dir: string): HistoryEntry[] {
  return withDbCopy(join(dir, 'places.sqlite'), (db) =>
    db
      .prepare('SELECT url, title, visit_count, last_visit_date FROM moz_places WHERE last_visit_date IS NOT NULL AND hidden = 0 ORDER BY last_visit_date DESC LIMIT ?')
      .all(HISTORY_LIMIT)
      .filter((r) => isWeb(r.url))
      .map((r) => ({ url: String(r.url), title: String(r.title || r.url), visits: Math.max(1, Number(r.visit_count) || 1), lastVisit: fromPrTime(r.last_visit_date) }))
  )
}

/** Reads what the user asked for from one source. Throws with a readable message on failure. */
export function readSource(id: string, what: { bookmarks: boolean; history: boolean }): ImportResult {
  const src = detectSources().find((s) => s.id === id)
  if (!src) throw new Error('That browser profile is no longer available.')
  const ff = src.kind === 'firefox'
  return {
    bookmarks: what.bookmarks && src.bookmarks ? (ff ? firefoxBookmarks(src.dir) : chromiumBookmarks(src.dir)) : [],
    history: what.history && src.history ? (ff ? firefoxHistory(src.dir) : chromiumHistory(src.dir)) : []
  }
}

/** Adds imported bookmarks not already saved; returns the new list and how many were added. */
export function mergeBookmarks(current: Bookmark[], incoming: Bookmark[]): { list: Bookmark[]; added: number } {
  const seen = new Set(current.map((b) => b.url))
  const fresh = incoming.filter((b) => !seen.has(b.url) && seen.add(b.url))
  return { list: [...current, ...fresh], added: fresh.length }
}

/** Merges imported history, keeping the most recent visit and the larger visit count. */
export function mergeHistory(current: HistoryEntry[], incoming: HistoryEntry[], cap: number): { list: HistoryEntry[]; added: number } {
  const byUrl = new Map(current.map((h) => [h.url, h]))
  let added = 0
  for (const h of incoming) {
    const old = byUrl.get(h.url)
    if (!old) {
      byUrl.set(h.url, h)
      added++
    } else {
      byUrl.set(h.url, {
        ...old,
        visits: Math.max(old.visits, h.visits),
        lastVisit: Math.max(old.lastVisit, h.lastVisit),
        title: old.title && old.title !== old.url ? old.title : h.title
      })
    }
  }
  const list = [...byUrl.values()].sort((a, b) => b.lastVisit - a.lastVisit).slice(0, cap)
  return { list, added }
}
