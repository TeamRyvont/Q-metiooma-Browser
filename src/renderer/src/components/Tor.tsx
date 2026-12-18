import { useStore, newTab, activeTab } from '../store'
import { Icon } from '../icons'
import { isInternal } from '../url'
import type { TorStatus } from '../types'

export const TOR_CENTER = 'qou://tor'

export function torStateLabel(s: TorStatus): string {
  switch (s.state) {
    case 'off': return 'Tor is off'
    case 'starting': return 'Starting Tor…'
    case 'bootstrapping': return `Connecting to Tor… ${s.progress}%`
    case 'ready': return s.circuits ? 'Connected to Tor' : 'Connected, but no circuits'
    case 'stopping': return 'Stopping Tor…'
    case 'error': return 'Tor isn’t connected'
  }
}

export function openTorCenter(section?: string): void {
  newTab(section ? `${TOR_CENTER}#${section}` : TOR_CENTER)
}

/**
 * Covers the web area of a Tor window while Tor isn't usable, so a blank or
 * failing page is never mistaken for a working (or a direct) connection.
 */
export function TorGate(): React.JSX.Element | null {
  const torWindow = useStore((s) => s.init.tor)
  const tor = useStore((s) => s.tor)
  const tab = useStore((s) => s.tabs.find((t) => t.id === s.activeId))
  if (!torWindow || !tab || isInternal(tab.url)) return null
  if (tor.state === 'ready' && !tor.killSwitch) return null

  const busy = tor.state === 'starting' || tor.state === 'bootstrapping' || tor.state === 'stopping'
  return (
    <div className="tor-gate">
      <div className="tor-gate-box">
        <Icon name="onion" size={56} />
        <h1>{torStateLabel(tor)}</h1>
        {busy && (
          <div className="tor-progress"><div style={{ width: `${Math.max(4, tor.progress)}%` }} /></div>
        )}
        {busy && tor.summary && <p className="dim">{tor.summary}</p>}
        {tor.error && <p className="tor-err">{tor.error}</p>}
        <p className="dim">
          {tor.state === 'ready'
            ? 'The kill switch is on: this tab cannot reach the network.'
            : 'Pages in this window only load through Tor. Until Tor connects, the kill switch blocks every request, so nothing goes out directly.'}
        </p>
        <div className="row">
          {(tor.state === 'off' || tor.state === 'error') && (
            <button className="btn primary" onClick={() => window.qou.invoke(tor.state === 'error' ? 'tor:restart' : 'tor:start')}>
              {tor.state === 'error' ? 'Try again' : 'Connect'}
            </button>
          )}
          <button className="btn" onClick={() => openTorCenter()}>Tor Control Center</button>
          {(tor.state === 'error' || tor.state === 'bootstrapping') && (
            <button className="btn" onClick={() => openTorCenter('bridges')}>Use a bridge</button>
          )}
        </div>
      </div>
    </div>
  )
}

/** Toolbar badge of a Tor window: shows the connection state and opens the Control Center. */
export function TorBadge(): React.JSX.Element | null {
  const torWindow = useStore((s) => s.init.tor)
  const tor = useStore((s) => s.tor)
  if (!torWindow) return null
  const cls = tor.state === 'ready' && !tor.killSwitch ? (tor.circuits ? 'ok' : 'warn') : tor.state === 'error' ? 'bad' : tor.state === 'off' ? 'off' : 'busy'
  return (
    <button className={`tor-badge ${cls}`} title={`${torStateLabel(tor)} — open the Tor Control Center`} onClick={() => {
      const t = activeTab()
      if (t?.url.startsWith(TOR_CENTER)) return
      openTorCenter()
    }}>
      <Icon name="onion" size={18} />
      <span>{tor.state === 'bootstrapping' ? `Tor ${tor.progress}%` : 'Tor'}</span>
    </button>
  )
}
