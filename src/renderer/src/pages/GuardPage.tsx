import { useEffect, useState } from 'react'
import { toast } from '../store'
import { Icon } from '../icons'
import { formatBytes, hostOf } from '../url'

interface GuardEntry {
  key: string
  origin: string
  permission: string
  allow: boolean
  expires: number
  session: boolean
}

interface GuardEvent {
  t: number
  origin: string
  permission: string
  decision: 'allowed' | 'blocked'
  how: string
  mode?: string
}

interface Dashboard {
  tabs: { id: number; title: string; url: string; pid: number; memKB: number }[]
  totalMemKB: number
  processes: number
  network: { site: string; requests: number; blocked: number; bytes: number; hosts: number }[]
  blocked: number
  requests: number
  bytes: number
  permissions: GuardEntry[]
}

const PERM_LABELS: Record<string, string> = {
  media: 'Camera & microphone',
  geolocation: 'Location',
  notifications: 'Notifications',
  'clipboard-read': 'Clipboard',
  'display-capture': 'Screen sharing',
  midi: 'MIDI devices',
  midiSysex: 'MIDI devices',
  hid: 'HID devices',
  serial: 'Serial ports',
  usb: 'USB devices',
  'idle-detection': 'Idle detection'
}

const label = (p: string): string => PERM_LABELS[p] ?? p

function ends(e: GuardEntry, now: number): string {
  if (e.session) return 'until you quit'
  if (!e.expires) return 'always'
  const mins = Math.max(0, Math.round((e.expires - now) / 60000))
  return mins >= 120 ? `ends in ${Math.round(mins / 60)} h` : `ends in ${mins} min`
}

/** Q-Guard: one place for what sites may do, and what they did. */
export function GuardPage(): React.JSX.Element {
  const [d, setD] = useState<Dashboard | null>(null)
  const [log, setLog] = useState<GuardEvent[]>([])
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    let alive = true
    const load = async (): Promise<void> => {
      const [dash, g] = await Promise.all([window.qou.invoke('dashboard:data'), window.qou.invoke('guard:list')])
      if (!alive) return
      setD(dash)
      setLog(g.log)
      setNow(Date.now())
    }
    load()
    const t = setInterval(load, 3000)
    const off = window.qou.on('guard:changed', load)
    return () => {
      alive = false
      clearInterval(t)
      off()
    }
  }, [])

  if (!d) return <div className="page-center" />
  const temporary = d.permissions.filter((p) => p.allow && (p.session || p.expires))
  const maxMem = Math.max(1, ...d.tabs.map((t) => t.memKB))
  const pidCount = new Map<number, number>()
  for (const t of d.tabs) pidCount.set(t.pid, (pidCount.get(t.pid) ?? 0) + 1)

  const revoke = async (key: string): Promise<void> => {
    await window.qou.invoke('guard:revoke', key)
  }
  const revokeTemp = async (): Promise<void> => {
    const n: number = await window.qou.invoke('guard:revoke-temporary')
    toast(n ? `Ended ${n} temporary ${n === 1 ? 'grant' : 'grants'}` : 'No temporary grants to end')
  }

  return (
    <div className="guard-page">
      <header className="tor-head">
        <Icon name="shield" size={44} />
        <div>
          <h1>Q-Guard</h1>
          <p className="dim">What sites may do, and what they did since the browser started. Private and Tor windows are never listed here.</p>
        </div>
      </header>

      <div className="guard-tiles">
        <div><b>{d.blocked.toLocaleString()}</b><span>trackers and ads blocked</span></div>
        <div><b>{d.requests.toLocaleString()}</b><span>requests allowed</span></div>
        <div><b>{formatBytes(d.bytes)}</b><span>received from sites</span></div>
        <div><b>{d.permissions.filter((p) => p.allow).length}</b><span>sites with a permission</span></div>
        <div><b>{formatBytes(d.totalMemKB * 1024)}</b><span>memory, {d.processes} processes</span></div>
      </div>

      <section className="card">
        <div className="guard-head">
          <h2>Site permissions</h2>
          <button className="btn" disabled={!temporary.length} onClick={revokeTemp}>End all temporary grants</button>
        </div>
        <p className="dim">Grants for an hour end by themselves; “until you quit” grants end when the browser closes. Revoked sites have to ask again.</p>
        {d.permissions.length === 0 ? (
          <p className="dim">No site has been allowed or blocked anything yet.</p>
        ) : (
          <table className="guard-table">
            <tbody>
              {d.permissions.map((p) => (
                <tr key={p.key + (p.session ? '#s' : '')}>
                  <td className="g-host" title={p.origin}>{p.origin.replace(/^https?:\/\//, '')}</td>
                  <td>{label(p.permission)}</td>
                  <td><span className={`g-dec ${p.allow ? 'ok' : 'bad'}`}>{p.allow ? 'Allowed' : 'Blocked'}</span></td>
                  <td className="dim">{p.allow ? ends(p, now) : 'always'}</td>
                  <td><button className="btn" onClick={() => revoke(p.key)}>Revoke</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <h2>Permission activity</h2>
        {log.length === 0 ? (
          <p className="dim">No site has asked for a permission since the browser started.</p>
        ) : (
          <table className="guard-table">
            <tbody>
              {log.slice(0, 40).map((e, i) => (
                <tr key={i}>
                  <td className="dim">{new Date(e.t).toLocaleTimeString()}</td>
                  <td className="g-host">{e.origin.replace(/^https?:\/\//, '')}</td>
                  <td>{label(e.permission)}</td>
                  <td><span className={`g-dec ${e.decision === 'allowed' ? 'ok' : 'bad'}`}>{e.decision}</span></td>
                  <td className="dim">{e.how}{e.mode ? ` · ${e.mode === 'hour' ? '1 hour' : e.mode === 'session' ? 'until quit' : 'always'}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <h2>Q-Network: sites and their connections</h2>
        <p className="dim">Per site you visited this session: how many requests went out, how many the blocker stopped, and how many different hosts were contacted. Open the shield on any page to see its hosts.</p>
        {d.network.length === 0 ? (
          <p className="dim">Nothing yet.</p>
        ) : (
          <table className="guard-table">
            <thead><tr><th>Site</th><th>Requests</th><th>Blocked</th><th>Hosts</th><th>Data</th></tr></thead>
            <tbody>
              {d.network.map((n) => (
                <tr key={n.site}>
                  <td className="g-host">{n.site}</td>
                  <td>{n.requests}</td>
                  <td className={n.blocked ? 'g-blk' : 'dim'}>{n.blocked}</td>
                  <td>{n.hosts}</td>
                  <td className="dim">{formatBytes(n.bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card">
        <h2>Q-Performance: memory per tab</h2>
        <p className="dim">Each tab’s renderer process. Tabs of the same site can share one process; their memory is shown once per process.</p>
        {d.tabs.length === 0 ? (
          <p className="dim">No web pages are open in normal windows.</p>
        ) : (
          <div className="guard-mem">
            {[...d.tabs].sort((a, b) => b.memKB - a.memKB).map((t) => (
              <div key={t.id} className="g-mem-row">
                <span className="g-mem-title" title={t.url}>{t.title || hostOf(t.url) || t.url}</span>
                <span className="g-mem-bar"><span style={{ width: `${(t.memKB / maxMem) * 100}%` }} /></span>
                <span className="g-mem-val">{formatBytes(t.memKB * 1024)}{(pidCount.get(t.pid) ?? 0) > 1 ? ' (shared)' : ''}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
