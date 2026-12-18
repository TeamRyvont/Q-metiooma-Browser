import { BrowserWindow, ipcMain, session } from 'electron'
import { stores, SiteShields } from './store'
import { savedDecision, remember } from './guard'

/** Shields are per site: the hostname without a leading "www.". Non-web URLs have no key. */
export function siteKey(url: string): string {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return ''
    return u.hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function shieldsFor(url: string): SiteShields | undefined {
  const key = siteKey(url)
  return key ? stores.shields.data[key] : undefined
}

/** True when the user turned ad and tracker blocking off for the site showing `url`. */
export function adsAllowedOn(url: string): boolean {
  return shieldsFor(url)?.adblock === false
}

/** True when the user blocked pop-up windows for the site showing `url`. */
export function popupsBlockedOn(url: string): boolean {
  return shieldsFor(url)?.popups === false
}

/** The permissions a site can be asked for, in the order the shields panel lists them. */
export const SITE_PERMISSIONS = ['media', 'geolocation', 'notifications', 'clipboard-read', 'display-capture', 'midi'] as const

function broadcast(): void {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('shields:changed', stores.shields.data)
}

export function registerShieldsIpc(partitions: { normal: string; incognito: string }): void {
  ipcMain.handle('shields:set', (_e, key: string, patch: SiteShields) => {
    if (typeof key !== 'string' || !key) return stores.shields.data
    const next: SiteShields = { ...stores.shields.data[key], ...patch }
    // Store only what differs from the defaults, so the file stays small.
    for (const k of Object.keys(next) as (keyof SiteShields)[]) if (next[k] !== false) delete next[k]
    const all = { ...stores.shields.data }
    if (Object.keys(next).length) all[key] = next
    else delete all[key]
    stores.shields.set(all)
    broadcast()
    return stores.shields.data
  })

  // Saved permission decisions for an origin: { media: true, geolocation: false, ... }.
  ipcMain.handle('site:permissions', (_e, origin: string) => {
    const out: Record<string, boolean> = {}
    for (const k of Object.keys(stores.permissions.data)) {
      const i = k.lastIndexOf('|')
      const v = savedDecision(k)
      if (k.slice(0, i) === origin && v !== undefined) out[k.slice(i + 1)] = v
    }
    return out
  })

  // value null forgets the decision, so the site has to ask again.
  ipcMain.handle('site:set-permission', (_e, origin: string, permission: string, value: boolean | null) => {
    if (typeof origin !== 'string' || typeof permission !== 'string') return
    const key = `${origin}|${permission}`
    if (value === null) {
      delete stores.permissions.data[key]
      delete stores.permissionExpiry.data[key]
      stores.permissions.save()
      stores.permissionExpiry.save()
    } else remember(key, !!value, 'always')
  })

  ipcMain.handle('site:clear-data', async (_e, origin: string, incognito: boolean) => {
    if (!/^https?:\/\/[^/]+$/.test(origin)) return false
    const ses = session.fromPartition(incognito ? partitions.incognito : partitions.normal)
    await ses.clearStorageData({ origin })
    return true
  })
}
