import { useEffect, useState } from 'react'
import { Icon } from '../icons'
import { formatBytes } from '../url'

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

interface TabNet {
  page: string
  since: number
  hosts: HostStat[]
}

export function hostFlags(h: HostStat): { label: string; cls: string; title: string }[] {
  const f: { label: string; cls: string; title: string }[] = []
  if (h.blocked) f.push({ label: 'tracker', cls: 'blk', title: `The ad and tracker blocker stopped ${h.blocked} request(s) to this host` })
  if (h.insecure) f.push({ label: 'insecure', cls: 'warn', title: 'Plain http from a secure (https) page: others on the network can read or change it' })
  if (h.local) f.push({ label: 'local network', cls: 'warn', title: 'A public site reached a device on your own computer or local network' })
  if (h.ipLiteral) f.push({ label: 'raw IP', cls: 'warn', title: 'Contacted by bare IP address instead of a name' })
  return f
}

/** Q-Network: the hosts this page has talked to, live. */
export function NetworkSection({ wcId }: { wcId?: number }): React.JSX.Element | null {
  const [data, setData] = useState<TabNet | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!wcId) return
    let alive = true
    const load = (): void => {
      window.qou.invoke('network:tab', wcId).then((d: TabNet | null) => alive && setData(d))
    }
    load()
    const t = setInterval(load, 1500)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [wcId])

  if (!wcId) return null
  const hosts = data?.hosts ?? []
  const third = hosts.filter((h) => h.thirdParty)
  const flagged = hosts.filter((h) => hostFlags(h).some((f) => f.cls === 'warn'))
  const bytes = hosts.reduce((a, h) => a + h.bytes, 0)

  return (
    <div className="net-sec">
      <button className="net-sum" onClick={() => setOpen(!open)}>
        <Icon name="globe" size={16} />
        <span>
          <b>{hosts.length}</b> {hosts.length === 1 ? 'domain' : 'domains'} contacted · <b>{third.length}</b> third-party
          {flagged.length > 0 && <span className="net-warn"> · {flagged.length} to check</span>}
          <span className="dim"> · {formatBytes(bytes)}</span>
        </span>
        <Icon name={open ? 'up' : 'down'} size={14} />
      </button>
      {open && (
        <div className="net-list">
          {hosts.length === 0 && <div className="dim net-empty">Nothing yet. Reload the page to see every connection.</div>}
          {hosts.map((h) => (
            <div key={h.host} className={`net-host ${h.thirdParty ? 'third' : 'first'}`}>
              <div className="net-name" title={h.host}>{h.host}</div>
              <div className="net-meta">
                {hostFlags(h).map((f) => (
                  <span key={f.label} className={`net-flag ${f.cls}`} title={f.title}>{f.label}</span>
                ))}
                <span className="dim">{h.requests}{h.blocked ? ` + ${h.blocked} blocked` : ''}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
