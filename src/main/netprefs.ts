import { app, ipcMain, WebContents } from 'electron'
import fs from 'fs'
import { dirname, join } from 'path'
import { stores, Settings } from './store'
import { isOnionHost } from './onion'
import { isLocalHost } from './network'

// ---------------------------------------------------------------------------
// Portable mode
// ---------------------------------------------------------------------------

let portableDir: string | null = null

/**
 * Keeps every byte of profile data next to the program instead of in the
 * user's profile, so the browser can live on a USB stick. Portable when:
 * - started from the Windows portable build (electron-builder sets PORTABLE_EXECUTABLE_DIR), or
 * - a file named "portable" sits next to the executable (next to the .app on macOS,
 *   next to the AppImage on Linux).
 * Must run before the app is ready and before any store is opened.
 */
export function setupPortableMode(): string | null {
  const roots: string[] = []
  if (process.env.PORTABLE_EXECUTABLE_DIR) roots.push(process.env.PORTABLE_EXECUTABLE_DIR)
  if (process.env.APPIMAGE) roots.push(dirname(process.env.APPIMAGE))
  const exeDir = dirname(process.execPath)
  roots.push(process.platform === 'darwin' ? join(exeDir, '..', '..', '..') : exeDir)
  const forced = !!process.env.PORTABLE_EXECUTABLE_DIR
  for (const root of roots) {
    if (!forced && !fs.existsSync(join(root, 'portable'))) continue
    const dir = join(root, 'Q-metiooma Data')
    try {
      fs.mkdirSync(dir, { recursive: true })
      fs.accessSync(dir, fs.constants.W_OK)
    } catch {
      continue // read-only medium: fall back to the normal profile
    }
    app.setPath('userData', dir)
    app.setPath('sessionData', dir)
    app.setPath('crashDumps', join(dir, 'Crashpad'))
    portableDir = dir
    return dir
  }
  return null
}

export function portableDataDir(): string | null {
  return portableDir
}

// ---------------------------------------------------------------------------
// DNS-over-HTTPS
// ---------------------------------------------------------------------------

export const DOH_PROVIDERS: Record<Exclude<Settings['dohProvider'], 'custom'>, string> = {
  cloudflare: 'https://cloudflare-dns.com/dns-query',
  google: 'https://dns.google/dns-query{?dns}',
  quad9: 'https://dns.quad9.net/dns-query'
}

export function validDohTemplate(t: string): boolean {
  if (typeof t !== 'string' || t.length > 300 || /[\s\x00-\x1f]/.test(t)) return false
  try {
    const u = new URL(t.replace('{?dns}', ''))
    return u.protocol === 'https:' && !!u.hostname
  } catch {
    return false
  }
}

/** Applies the DoH settings. Tor windows are unaffected: tor resolves names at the exit. */
export function applyDoh(): void {
  const s = stores.settings.data
  if (s.dohMode === 'system') {
    app.configureHostResolver({ secureDnsMode: 'off', secureDnsServers: [] })
    return
  }
  const server = s.dohProvider === 'custom' ? s.dohCustom : DOH_PROVIDERS[s.dohProvider]
  if (!server || !validDohTemplate(server)) {
    // Never silently drop to plain DNS when "secure only" was asked for but the server is invalid:
    // keep secure mode with no server, so lookups fail loudly instead of leaking.
    app.configureHostResolver({ secureDnsMode: s.dohMode === 'secure' ? 'secure' : 'off', secureDnsServers: [] })
    return
  }
  app.configureHostResolver({ secureDnsMode: s.dohMode, secureDnsServers: [server] })
}

// ---------------------------------------------------------------------------
// HTTPS-only
// ---------------------------------------------------------------------------

/** Hosts the user chose to visit over plain http, until the browser quits. */
const httpAllowed = new Set<string>()
/** Per tab: hosts whose http address was rewritten to https in the current navigation. */
const upgraded = new Map<number, Set<string>>()

/** The URL as https, if HTTPS-only applies to it (public name, default port, not excepted). */
export function upgradable(url: string): URL | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.protocol !== 'http:') return null
  const h = u.hostname
  // Like Chrome's HTTPS-First: only real public names on the default port.
  if (u.port && u.port !== '80') return null
  if (!h.includes('.') || isLocalHost(h) || isOnionHost(h) || httpAllowed.has(h)) return null
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.startsWith('[')) return null
  return u
}

/** Codes where the http address cannot work either, so no fallback is offered. */
const NO_FALLBACK = new Set([-3, -20, -105, -106, -137, -21])

/**
 * Watches one tab. `always` is true for Tor tabs: they are HTTPS-only whatever
 * the setting says, because a Tor exit can read and change plain http.
 */
export function guardHttps(contents: WebContents, always: boolean): void {
  const on = (): boolean => always || stores.settings.data.httpsOnly
  const id = contents.id
  const mark = (host: string): void => {
    let set = upgraded.get(id)
    if (!set) upgraded.set(id, (set = new Set()))
    set.add(host)
  }
  const fail = (httpUrl: string, code: number): void => {
    contents.hostWebContents?.send('https-only:failed', { webContentsId: id, url: httpUrl, code })
  }

  contents.on('did-start-navigation', (details) => {
    if (!details.isMainFrame || details.isSameDocument) return
    if (!details.url.startsWith('http:')) {
      if (!details.url.startsWith('https:')) upgraded.delete(id)
      return
    }
    if (!on()) return
    const u = upgradable(details.url)
    if (!u) return
    u.protocol = 'https:'
    mark(u.hostname)
    // Starting the https load cancels the http one before any request is sent.
    setImmediate(() => !contents.isDestroyed() && contents.loadURL(u.toString()))
  })

  contents.on('will-redirect', (e, url, _inPlace, isMainFrame) => {
    if (!isMainFrame || !on() || !url.startsWith('http:')) return
    const u = upgradable(url)
    if (!u) return
    e.preventDefault()
    if (upgraded.get(id)?.has(u.hostname)) {
      // The site's https address sends us back to http: it doesn't support https.
      fail(url, -1001)
      return
    }
    u.protocol = 'https:'
    mark(u.hostname)
    setImmediate(() => !contents.isDestroyed() && contents.loadURL(u.toString()))
  })

  contents.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || NO_FALLBACK.has(code)) return
    let u: URL
    try {
      u = new URL(url)
    } catch {
      return
    }
    if (u.protocol !== 'https:' || !upgraded.get(id)?.has(u.hostname)) return
    u.protocol = 'http:'
    fail(u.toString(), code)
  })

  contents.on('did-navigate', (_e, url) => {
    if (url.startsWith('https:')) upgraded.delete(id)
  })
  contents.once('destroyed', () => upgraded.delete(id))
}

export function registerNetprefsIpc(): void {
  ipcMain.handle('https-only:allow', (_e, url: string) => {
    try {
      const u = new URL(url)
      if (u.protocol === 'http:') httpAllowed.add(u.hostname)
    } catch {
      /* ignore */
    }
  })
  ipcMain.handle('doh:validate', (_e, t: string) => validDohTemplate(t))
}
