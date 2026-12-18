import { BrowserWindow, ipcMain } from 'electron'
import { stores } from './store'

/**
 * Q-Guard: the permission firewall.
 *
 * Decisions are keyed "origin|permission" in stores.permissions (true/false).
 * A grant can expire: stores.permissionExpiry holds its end time, and an
 * expired grant is forgotten the next time it is looked at (and by a sweep
 * every minute), so the site has to ask again. "This session" grants live in
 * memory only and end when the browser quits.
 */

export type GrantMode = 'hour' | 'day' | 'session' | 'always'

export interface GuardEvent {
  t: number
  origin: string
  permission: string
  decision: 'allowed' | 'blocked'
  how: 'asked' | 'remembered' | 'private window' | 'Tor window' | 'unsupported'
  mode?: GrantMode
}

export interface GuardEntry {
  key: string
  origin: string
  permission: string
  allow: boolean
  /** Unix ms when the grant ends; 0 = never (until the browser quits, for session grants). */
  expires: number
  session: boolean
}

const sessionGrants = new Map<string, boolean>()
const log: GuardEvent[] = []

function expiryStore(): Record<string, number> {
  return stores.permissionExpiry.data
}

function forget(key: string): void {
  delete stores.permissions.data[key]
  delete expiryStore()[key]
  stores.permissions.save()
  stores.permissionExpiry.save()
}

/** The remembered decision for origin|permission, or undefined if the site must ask. */
export function savedDecision(key: string): boolean | undefined {
  if (sessionGrants.has(key)) return sessionGrants.get(key)
  const exp = expiryStore()[key]
  if (exp && exp <= Date.now()) {
    forget(key)
    return undefined
  }
  return stores.permissions.data[key]
}

export function remember(key: string, allow: boolean, mode: GrantMode): void {
  if (mode === 'session') {
    sessionGrants.set(key, allow)
    return
  }
  stores.permissions.data[key] = allow
  const ms = mode === 'hour' ? 3600_000 : mode === 'day' ? 86_400_000 : 0
  if (ms) expiryStore()[key] = Date.now() + ms
  else delete expiryStore()[key]
  stores.permissions.save()
  stores.permissionExpiry.save()
  broadcast()
}

export function logPermission(e: Omit<GuardEvent, 't'>): void {
  log.push({ t: Date.now(), ...e })
  if (log.length > 300) log.splice(0, log.length - 300)
  broadcast()
}

/** Ends every grant that is not permanent (session and timed ones). Used by Panic Mode too. */
export function revokeTemporary(): number {
  let n = sessionGrants.size
  sessionGrants.clear()
  for (const key of Object.keys(expiryStore())) {
    forget(key)
    n++
  }
  broadcast()
  return n
}

export function guardEntries(): GuardEntry[] {
  const out: GuardEntry[] = []
  const split = (key: string): [string, string] => {
    const i = key.lastIndexOf('|')
    return [key.slice(0, i), key.slice(i + 1)]
  }
  for (const key of Object.keys(stores.permissions.data)) {
    const allow = savedDecision(key)
    if (allow === undefined) continue
    const [origin, permission] = split(key)
    out.push({ key, origin, permission, allow, expires: expiryStore()[key] ?? 0, session: false })
  }
  for (const [key, allow] of sessionGrants) {
    const [origin, permission] = split(key)
    out.push({ key, origin, permission, allow, expires: 0, session: true })
  }
  return out.sort((a, b) => a.origin.localeCompare(b.origin) || a.permission.localeCompare(b.permission))
}

function broadcast(): void {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('guard:changed')
}

export function registerGuardIpc(): void {
  ipcMain.handle('guard:list', () => ({ entries: guardEntries(), log: log.slice().reverse() }))
  ipcMain.handle('guard:revoke', (_e, key: string) => {
    if (typeof key !== 'string') return
    sessionGrants.delete(key)
    forget(key)
    broadcast()
  })
  ipcMain.handle('guard:revoke-temporary', () => revokeTemporary())

  // Expired grants disappear from the dashboard without waiting for the site to ask.
  setInterval(() => {
    const now = Date.now()
    let changed = false
    for (const [key, exp] of Object.entries(expiryStore())) {
      if (exp <= now) {
        forget(key)
        changed = true
      }
    }
    if (changed) broadcast()
  }, 60_000).unref?.()
}
