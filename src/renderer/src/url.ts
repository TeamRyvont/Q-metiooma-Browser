import { TILE_ICONS } from './tileIcons'
import type { CustomEngine } from './types'

export const NEWTAB = 'qou://newtab'

export interface EngineDef {
  name: string
  search: string
  home: string
}

export const engines: Record<string, EngineDef> = {
  google: { name: 'Google', search: 'https://www.google.com/search?q=%s', home: 'https://www.google.com' },
  bing: { name: 'Bing', search: 'https://www.bing.com/search?q=%s', home: 'https://www.bing.com' },
  duckduckgo: { name: 'DuckDuckGo', search: 'https://duckduckgo.com/?q=%s', home: 'https://duckduckgo.com' },
  brave: { name: 'Brave Search', search: 'https://search.brave.com/search?q=%s', home: 'https://search.brave.com' }
}

// The user's own engines; the store keeps this in step with settings.
let custom: CustomEngine[] = []
export function setCustomEngines(list: CustomEngine[]): void {
  custom = Array.isArray(list) ? list : []
}

/** A built-in engine key, or 'custom:<id>'. Unknown keys fall back to Google. */
export function getEngine(key: string): EngineDef {
  if (key.startsWith('custom:')) {
    const c = custom.find((x) => 'custom:' + x.id === key)
    if (c) {
      let home = ''
      try {
        home = new URL(c.url.replace(/%s/g, '')).origin
      } catch {
        /* keep empty */
      }
      return { name: c.name, search: c.url, home }
    }
  }
  return engines[key] ?? engines.google
}

export function searchUrl(engine: string, q: string): string {
  return getEngine(engine).search.replace(/%s/g, encodeURIComponent(q))
}

/** "w cats" → the custom engine with keyword "w", query "cats". */
export function keywordSearch(input: string): { engine: CustomEngine; query: string } | null {
  const m = /^(\S+)\s+(\S.*)$/.exec(input.trim())
  if (!m) return null
  const engine = custom.find((c) => c.keyword.toLowerCase() === m[1].toLowerCase())
  return engine ? { engine, query: m[2] } : null
}

export function isInternal(url: string): boolean {
  return /^qou:\/\//i.test(url)
}

/** Turns whatever was typed in the address bar into a URL. */
export function toUrl(input: string, engine: string): string {
  const t = input.trim()
  if (!t) return NEWTAB
  const kw = keywordSearch(t)
  if (kw) return kw.engine.url.replace(/%s/g, encodeURIComponent(kw.query))
  if (isInternal(t)) return t.toLowerCase()
  if (/^(https?|file|view-source|about|data|chrome):/i.test(t)) return t
  if (/^[a-z]:[\\/]/i.test(t)) return 'file:///' + t.replace(/\\/g, '/')
  if (/^localhost(:\d+)?(\/.*)?$/i.test(t) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(t)) return 'http://' + t
  // Onion services usually serve plain http: tor already encrypts end to end.
  if (!/\s/.test(t) && /^[\w.-]+\.onion(:\d+)?([/?#].*)?$/i.test(t)) return 'http://' + t
  if (!/\s/.test(t) && /^[\w.-]+\.[a-z]{2,}(:\d+)?([/?#].*)?$/i.test(t)) return 'https://' + t
  return searchUrl(engine, t)
}

/** What the address bar shows for a URL (Chrome-style: hides https://www.). */
export function displayUrl(url: string): string {
  if (!url || url === NEWTAB) return ''
  return url
}

export function prettyUrl(url: string): string {
  if (!url || url === NEWTAB) return ''
  if (isInternal(url)) return url
  try {
    const u = new URL(url)
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      const rest = (u.pathname === '/' ? '' : u.pathname) + u.search + u.hash
      return u.hostname.replace(/^www\./, '') + rest
    }
  } catch {
    /* not a URL */
  }
  return url
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export function searchQueryOf(url: string): string | null {
  try {
    const u = new URL(url)
    if (/(^|\.)(google|bing|duckduckgo|brave)\.[a-z.]+$/.test(u.hostname) && /\/search|^\/$/.test(u.pathname)) {
      return u.searchParams.get('q')
    }
  } catch {
    /* ignore */
  }
  return null
}

/** Bundled favicon for a known default shortcut, if we ship one. */
export function tileIcon(url: string): string {
  const h = hostOf(url)
  if (!h) return ''
  const bare = h.replace(/^www\./, '')
  const base = bare.split('.').slice(-2).join('.')
  return TILE_ICONS[h] ?? TILE_ICONS[bare] ?? TILE_ICONS[base] ?? ''
}

/**
 * Icon for a site we have no real favicon for: a letter chip drawn locally.
 *
 * This used to call Google's favicon service, which told Google every host
 * in your shortcuts, history and open tabs — on every New Tab. It also made
 * the New Tab page wait on eight network round trips before it finished
 * loading. A data URI costs nothing and leaks nothing; real favicons still
 * come from the pages themselves once a site has been visited.
 */
export function faviconFallback(url: string): string {
  const h = hostOf(url).replace(/^www\./, '')
  if (!h) return ''
  const ch = h[0]
  const letter = /[a-z0-9]/i.test(ch) ? ch.toUpperCase() : '?'
  let hash = 7
  for (const c of h) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
    `<rect width="32" height="32" rx="8" fill="hsl(${hash % 360} 52% 46%)"/>` +
    `<text x="16" y="22" text-anchor="middle" fill="#fff" ` +
    `font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="17" font-weight="600">${letter}</text>` +
    `</svg>`
  return 'data:image/svg+xml,' + encodeURIComponent(svg)
}

export const internalTitles: Record<string, string> = {
  'qou://newtab': 'New Tab',
  'qou://settings': 'Settings',
  'qou://history': 'History',
  'qou://bookmarks': 'Bookmarks',
  'qou://downloads': 'Downloads',
  'qou://tor': 'Tor Control Center',
  'qou://guard': 'Q-Guard'
}

export function isOnionUrl(url: string): boolean {
  const h = hostOf(url)
  return h === 'onion' || h.endsWith('.onion')
}

export function formatBytes(n: number): string {
  if (!n || n < 0) return '0 B'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)))
  return `${(n / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${u[i]}`
}
