import { app, ipcMain, Session, webContents } from 'electron'
import { join } from 'path'
import fs from 'fs/promises'
import { ElectronBlocker } from '@ghostery/adblocker-electron'
import { adsAllowedOn } from './shields'

let blocker: ElectronBlocker | null = null
let loading: Promise<ElectronBlocker | null> | null = null
const sessions = new Set<Session>()
const counts = new Map<number, number>()
let enabled = true

function load(): Promise<ElectronBlocker | null> {
  if (!loading) {
    loading = ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
      path: join(app.getPath('userData'), 'adblock-engine.bin'),
      read: fs.readFile,
      write: fs.writeFile
    })
      .then((b) => {
        blocker = b
        allowListSites(b)
        b.on('request-blocked', (req) => {
          const id = req.tabId
          if (typeof id !== 'number' || id < 0) return
          const n = (counts.get(id) ?? 0) + 1
          counts.set(id, n)
          const wc = webContents.fromId(id)
          wc?.hostWebContents?.send('adblock:blocked', { webContentsId: id, count: n })
        })
        return b
      })
      .catch((e) => {
        console.error('Adblock engine failed to load:', e?.message ?? e)
        loading = null
        return null
      })
  }
  return loading
}

/** URL of the top-level page a request belongs to, so a site's shields cover its iframes too. */
function topUrl(webContentsId: number | undefined): string {
  if (typeof webContentsId !== 'number') return ''
  const wc = webContents.fromId(webContentsId)
  return wc && !wc.isDestroyed() ? wc.getURL() : ''
}

/**
 * Per-site shields: skip blocking on sites the user turned it off for. The
 * library's session hooks call these instance handlers on every request, so
 * wrapping them here covers network, CSP and cosmetic filtering alike.
 */
function allowListSites(b: ElectronBlocker): void {
  const onBeforeRequest = b.onBeforeRequest
  b.onBeforeRequest = (details, cb) => (adsAllowedOn(topUrl(details.webContentsId)) ? cb({}) : onBeforeRequest(details, cb))
  const onHeadersReceived = b.onHeadersReceived
  b.onHeadersReceived = (details, cb) => (adsAllowedOn(topUrl(details.webContentsId)) ? cb({}) : onHeadersReceived(details, cb))
  const onInjectCosmeticFilters = b.onInjectCosmeticFilters
  b.onInjectCosmeticFilters = async (event, url, msg) => {
    if (adsAllowedOn(event.sender.getURL())) return
    return onInjectCosmeticFilters(event, url, msg)
  }
}

function apply(): void {
  if (!blocker) return
  for (const s of sessions) {
    const on = blocker.isBlockingEnabled(s)
    if (enabled && !on) {
      // The library registers global IPC handlers per session; the handlers are
      // identical for every session, so drop the previous ones before re-adding.
      ipcMain.removeHandler('@ghostery/adblocker/inject-cosmetic-filters')
      ipcMain.removeHandler('@ghostery/adblocker/is-mutation-observer-enabled')
      blocker.enableBlockingInSession(s)
    }
    if (!enabled && on) blocker.disableBlockingInSession(s)
  }
}

export function registerAdblockSession(s: Session): void {
  sessions.add(s)
  load().then(apply)
}

export function setAdblockEnabled(value: boolean): void {
  enabled = value
  if (value) load().then(apply)
  else apply()
}

export function resetBlockedCount(webContentsId: number): void {
  counts.set(webContentsId, 0)
}
