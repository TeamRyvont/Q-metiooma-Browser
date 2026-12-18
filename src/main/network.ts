import { ipcMain, Session, webContents } from 'electron'

/**
 * Q-Network: who a page talks to.
 *
 * Every finished or blocked request of a tab is attributed to the host it
 * went to. A tab's record resets when its main frame navigates. Nothing is
 * written to disk. A few patterns are flagged because they are worth a look,
 * not because they are proof of anything:
 * - "insecure": plain http from an https page;
 * - "local network": a public page reaching localhost or a private address;
 * - "raw IP": a request to a bare IP address instead of a name;
 * - "tracker": the ad/tracker blocker stopped requests to this host.
 */

export interface HostStat {
  host: string
  requests: number
  blocked: number
  bytes: number
  thirdParty: boolean
  insecure: boolean
  local: boolean
  ipLiteral: boolean
  types: Record<string, number>
}

interface TabRecord {
  page: string
  started: number
  hosts: Map<string, HostStat>
}

const tabs = new Map<number, TabRecord>()
/** Totals since the browser started, per site the user was on (for the dashboard). */
const totals = new Map<string, { requests: number; blocked: number; bytes: number; hosts: Set<string> }>()

// Common two-label public suffixes, so "bbc.co.uk" and "news.bbc.co.uk" count as one site.
const SECOND_LEVEL = new Set(['co', 'com', 'net', 'org', 'gov', 'edu', 'ac', 'or', 'ne', 'go', 'gob', 'nic'])

export function baseDomain(host: string): string {
  if (isIp(host)) return host
  const p = host.replace(/\.$/, '').split('.')
  if (p.length <= 2) return p.join('.')
  const tld = p[p.length - 1]
  const sld = p[p.length - 2]
  return tld.length === 2 && SECOND_LEVEL.has(sld) ? p.slice(-3).join('.') : p.slice(-2).join('.')
}

function isIp(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || /^\[.*\]$/.test(host)
}

export function isLocalHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase()
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '::1') return true
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h)
  if (!m) return /^f[cd][0-9a-f]{2}:/.test(h) || h.startsWith('fe80:')
  const a = Number(m[1])
  const b = Number(m[2])
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || a === 0
}

function pageOf(id: number): string {
  const wc = webContents.fromId(id)
  return wc && !wc.isDestroyed() ? wc.getURL() : ''
}

function record(id: number | undefined, url: string, type: string, bytes: number, blocked: boolean, keepTotals: boolean): void {
  if (typeof id !== 'number' || id < 0) return
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return
  }
  if (!/^(https?|wss?):$/.test(u.protocol)) return
  const page = pageOf(id)
  let pageUrl: URL | null = null
  try {
    pageUrl = new URL(page)
  } catch {
    /* tab without a web page yet */
  }
  if (!pageUrl || !/^https?:$/.test(pageUrl.protocol)) return

  let rec = tabs.get(id)
  if (!rec) {
    rec = { page: pageUrl.hostname, started: Date.now(), hosts: new Map() }
    tabs.set(id, rec)
  }
  const host = u.hostname
  let s = rec.hosts.get(host)
  if (!s) {
    s = {
      host,
      requests: 0,
      blocked: 0,
      bytes: 0,
      thirdParty: baseDomain(host) !== baseDomain(pageUrl.hostname),
      insecure: false,
      local: false,
      ipLiteral: isIp(host) && !isLocalHost(host),
      types: {}
    }
    rec.hosts.set(host, s)
  }
  if (blocked) s.blocked++
  else s.requests++
  s.bytes += bytes
  s.types[type] = (s.types[type] ?? 0) + 1
  if (pageUrl.protocol === 'https:' && (u.protocol === 'http:' || u.protocol === 'ws:') && !isLocalHost(host)) s.insecure = true
  if (isLocalHost(host) && !isLocalHost(pageUrl.hostname)) s.local = true

  if (!keepTotals) return
  const site = baseDomain(pageUrl.hostname)
  let t = totals.get(site)
  if (!t) {
    t = { requests: 0, blocked: 0, bytes: 0, hosts: new Set() }
    totals.set(site, t)
  }
  if (blocked) t.blocked++
  else t.requests++
  t.bytes += bytes
  t.hosts.add(host)
}

function headerBytes(headers: Record<string, string[]> | undefined): number {
  if (!headers) return 0
  for (const [k, v] of Object.entries(headers)) if (k.toLowerCase() === 'content-length') return Number(v[0]) || 0
  return 0
}

/**
 * Watches a session's finished and blocked requests. Uses only events nothing
 * else listens to. Private sessions are tracked per tab but never added to the
 * app-wide totals, so the dashboard can't reveal what a private window did.
 */
export function observeSession(ses: Session, opts: { private: boolean }): void {
  const keep = !opts.private
  ses.webRequest.onCompleted((d) => record(d.webContentsId, d.url, d.resourceType, d.fromCache ? 0 : headerBytes(d.responseHeaders), false, keep))
  ses.webRequest.onErrorOccurred((d) => {
    if (d.error === 'net::ERR_BLOCKED_BY_CLIENT') record(d.webContentsId, d.url, d.resourceType, 0, true, keep)
  })
}

export function resetTabNetwork(id: number): void {
  tabs.delete(id)
}

export function tabNetwork(id: number): { page: string; since: number; hosts: HostStat[] } | null {
  const rec = tabs.get(id)
  if (!rec) return null
  const hosts = [...rec.hosts.values()].sort((a, b) => Number(b.thirdParty) - Number(a.thirdParty) || b.requests + b.blocked - (a.requests + a.blocked))
  return { page: rec.page, since: rec.started, hosts }
}

export function networkTotals(): { site: string; requests: number; blocked: number; bytes: number; hosts: number }[] {
  return [...totals.entries()]
    .map(([site, t]) => ({ site, requests: t.requests, blocked: t.blocked, bytes: t.bytes, hosts: t.hosts.size }))
    .sort((a, b) => b.requests + b.blocked - (a.requests + a.blocked))
    .slice(0, 30)
}

export function registerNetworkIpc(): void {
  ipcMain.handle('network:tab', (_e, id: number) => (typeof id === 'number' ? tabNetwork(id) : null))
}
