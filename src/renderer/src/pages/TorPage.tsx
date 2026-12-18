import { useEffect, useRef, useState } from 'react'
import { useStore, updateSettings, toast } from '../store'
import { Icon } from '../icons'
import { torStateLabel } from '../components/Tor'
import type { Settings, TorCircuit, TorLog } from '../types'

type Check = { ok: boolean; isTor?: boolean; ip?: string; error?: string } | null

const bridgeOptions: [Settings['torBridges'], string, string][] = [
  ['none', 'No bridge', 'Connect to the Tor network directly. Best where Tor isn’t blocked.'],
  ['obfs4', 'obfs4', 'Makes Tor traffic look random. Works in many places that block Tor.'],
  ['snowflake', 'Snowflake', 'Routes through volunteer proxies over WebRTC. Good for heavy censorship.'],
  ['meek', 'meek', 'Looks like traffic to a big website. Slow, but hard to block.'],
  ['custom', 'Bridges I provide', 'Paste bridge lines from bridges.torproject.org or a trusted friend.']
]

/** Q-TOR Control Center (qou://tor). Everything shown here comes from tor itself. */
export function TorPage({ section }: { section?: string }): React.JSX.Element {
  const tor = useStore((s) => s.tor)
  const torWindow = useStore((s) => s.init.tor)
  const settings = useStore((s) => s.settings)
  const [circuits, setCircuits] = useState<TorCircuit[]>([])
  const [logs, setLogs] = useState<TorLog[]>([])
  const [check, setCheck] = useState<Check>(null)
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [bridgeMode, setBridgeMode] = useState(settings.torBridges)
  const [custom, setCustom] = useState(settings.torCustomBridges)
  const [bridgeErr, setBridgeErr] = useState('')
  const logRef = useRef<HTMLPreElement>(null)

  // Circuits and logs refresh while the page is open.
  useEffect(() => {
    let alive = true
    const load = async (): Promise<void> => {
      const [c, l] = await Promise.all([window.qou.invoke('tor:circuits'), window.qou.invoke('tor:logs')])
      if (!alive) return
      setCircuits(c)
      setLogs(l)
    }
    load()
    const t = setInterval(load, 4000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [tor.state])

  useEffect(() => {
    const el = logRef.current
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 60) el.scrollTop = el.scrollHeight
  }, [logs])

  useEffect(() => {
    if (section) document.getElementById(`tor-${section}`)?.scrollIntoView()
  }, [section])

  const act = async (ch: string): Promise<void> => {
    setBusy(true)
    try {
      await window.qou.invoke(ch)
    } finally {
      setBusy(false)
    }
  }

  const identity = async (): Promise<void> => {
    setBusy(true)
    const r: { ok: boolean; error?: string } = await window.qou.invoke('tor:new-identity')
    setBusy(false)
    setCheck(null)
    if (!r.ok) toast(`New identity failed: ${r.error}`)
    else if (!torWindow) toast('New identity: new Tor circuits, cookies and site data cleared')
  }

  const runCheck = async (): Promise<void> => {
    setChecking(true)
    setCheck(await window.qou.invoke('tor:check'))
    setChecking(false)
  }

  const saveBridges = async (): Promise<void> => {
    if (bridgeMode === 'custom') {
      const err: string = await window.qou.invoke('tor:validate-bridges', custom)
      if (err || !custom.trim()) {
        setBridgeErr(err || 'Paste at least one bridge line.')
        return
      }
    }
    setBridgeErr('')
    await updateSettings({ torBridges: bridgeMode, torCustomBridges: custom })
    if (tor.state !== 'off') {
      toast('Bridge settings saved. Reconnecting to Tor…')
      await window.qou.invoke('tor:restart')
    } else toast('Bridge settings saved')
  }

  const running = tor.state === 'ready' || tor.state === 'bootstrapping' || tor.state === 'starting'
  const pill = tor.state === 'ready' && !tor.killSwitch ? (tor.circuits ? 'ok' : 'warn') : tor.state === 'error' ? 'bad' : 'busy'

  return (
    <div className="tor-page">
      <header className="tor-head">
        <Icon name="onion" size={44} />
        <div>
          <h1>Q-TOR Control Center</h1>
          <p className="dim">Tor windows send every page through the Tor network, run by the bundled tor {tor.version ? tor.version.split(' ')[0] : ''}.</p>
        </div>
      </header>

      <section className="card tor-status">
        <div className="tor-status-row">
          <span className={`tor-pill ${pill}`}>{torStateLabel(tor)}</span>
          <div className="tor-actions">
            {!running && tor.state !== 'stopping' && (
              <button className="btn primary" disabled={busy || !tor.available} onClick={() => act('tor:start')}>Connect</button>
            )}
            {running && <button className="btn" disabled={busy} onClick={() => act('tor:stop')}>Disconnect</button>}
            <button className="btn" disabled={busy || !tor.available} onClick={() => act('tor:restart')}>Restart</button>
            <button className="btn primary" disabled={busy || tor.state !== 'ready'} onClick={identity} title="New circuits, and all Tor cookies and site data cleared">
              New identity
            </button>
            {!torWindow && (
              <button className="btn" onClick={() => window.qou.invoke('window:new', { tor: true })}>New Tor window</button>
            )}
          </div>
        </div>
        {(tor.state === 'starting' || tor.state === 'bootstrapping') && (
          <>
            <div className="tor-progress"><div style={{ width: `${Math.max(4, tor.progress)}%` }} /></div>
            <p className="dim">{tor.summary}</p>
          </>
        )}
        {tor.error && <p className="tor-err">{tor.error}</p>}
        {!tor.available && (
          <p className="tor-err">The Tor program isn’t included in this build. Developers: run <code>node scripts/fetch-tor.mjs</code>, then rebuild.</p>
        )}

        <div className="tor-grid">
          <div><span>Kill switch</span><b className={tor.killSwitch ? 'on' : ''}>{tor.killSwitch ? 'Blocking all Tor traffic' : 'Armed (traffic flows through Tor)'}</b></div>
          <div><span>SOCKS5 proxy</span><b>{tor.socks || '—'}</b></div>
          <div><span>Circuits</span><b>{tor.state === 'ready' ? (tor.circuits ? 'Can build circuits' : 'Cannot build circuits') : '—'}</b></div>
          <div><span>Bridges</span><b>{bridgeOptions.find((b) => b[0] === tor.bridges)?.[1] ?? tor.bridges}</b></div>
          <div><span>Automatic restarts</span><b>{tor.restarts}</b></div>
          <div><span>Last new identity</span><b>{tor.lastIdentity ? new Date(tor.lastIdentity).toLocaleTimeString() : '—'}</b></div>
        </div>

        <div className="tor-check">
          <button className="btn" disabled={checking || tor.state !== 'ready'} onClick={runCheck}>{checking ? 'Checking…' : 'Check my connection'}</button>
          {check && (
            check.ok ? (
              <span className={check.isTor ? 'ok' : 'bad'}>
                {check.isTor ? `check.torproject.org confirms you’re using Tor. Sites see the exit address ${check.ip}.` : `check.torproject.org says this is NOT Tor (address ${check.ip}).`}
              </span>
            ) : (
              <span className="bad">Check failed: {check.error}</span>
            )
          )}
        </div>
      </section>

      <section className="card">
        <h2>Circuits</h2>
        <p className="dim">The relays your traffic is using right now, as reported by tor. The last hop is the exit relay that sites see (onion services never see an exit).</p>
        {tor.state !== 'ready' ? (
          <p className="dim">Connect to see circuits.</p>
        ) : circuits.length === 0 ? (
          <p className="dim">No circuits in use yet. Open a page in a Tor window.</p>
        ) : (
          <div className="tor-circuits">
            {circuits.map((c) => (
              <div key={c.id} className="tor-circuit">
                <div className="tc-targets">
                  {c.targets.length ? c.targets.slice(0, 4).join(', ') + (c.targets.length > 4 ? ` +${c.targets.length - 4}` : '') : <span className="dim">idle</span>}
                  <span className="tc-purpose">{c.purpose.startsWith('HS_') ? 'onion service' : c.purpose === 'CONFLUX_LINKED' ? 'multipath (conflux)' : ''}</span>
                </div>
                <div className="tc-path">
                  <span className="tc-node you">You</span>
                  {c.relays.map((r, i) => (
                    <span key={r.fingerprint} className="tc-hop">
                      <span className="tc-arrow">→</span>
                      <span className="tc-node" title={`${r.fingerprint}${r.ip ? ` · ${r.ip}` : ''}`}>
                        {r.country && <span className="tc-cc">{r.country.toUpperCase()}</span>}
                        {r.bridge ? 'Bridge' : r.nickname || r.fingerprint.slice(0, 8)}
                        <small>{i === 0 ? (r.bridge ? 'bridge' : 'guard') : i === c.relays.length - 1 && !c.purpose.startsWith('HS_') ? 'exit' : 'middle'}</small>
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card" id="tor-bridges">
        <h2>Bridges</h2>
        <p className="dim">If Tor is blocked where you are, a bridge can get you connected. Built-in bridges come from the Tor Project’s bundle.</p>
        <div className="tor-bridges">
          {bridgeOptions.map(([v, label, desc]) => (
            <label key={v} className={`tor-bridge ${bridgeMode === v ? 'sel' : ''}`}>
              <input type="radio" name="bridge" checked={bridgeMode === v} onChange={() => setBridgeMode(v)} />
              <div>
                <b>{label}</b>
                <div className="dim">{desc}</div>
              </div>
            </label>
          ))}
        </div>
        {bridgeMode === 'custom' && (
          <textarea className="tor-custom" rows={4} spellCheck={false} placeholder="obfs4 192.0.2.1:443 FINGERPRINT cert=… iat-mode=0" value={custom} onChange={(e) => setCustom(e.target.value)} />
        )}
        {bridgeErr && <p className="tor-err">{bridgeErr}</p>}
        <div className="row">
          <button className="btn primary" disabled={bridgeMode === settings.torBridges && custom === settings.torCustomBridges} onClick={saveBridges}>Save bridge settings</button>
        </div>
        <label className="set-row">
          <div className="set-text">
            <div>Reconnect automatically</div>
            <div className="set-desc">If tor stops unexpectedly while a Tor window is open, start it again (up to 5 tries). Tor tabs stay blocked until it’s back.</div>
          </div>
          <input type="checkbox" className="switch" checked={settings.torAutoReconnect} onChange={(e) => updateSettings({ torAutoReconnect: e.target.checked })} />
        </label>
      </section>

      <section className="card tor-limits">
        <h2>What Tor mode does, and what it doesn’t</h2>
        <div className="tor-cols">
          <div>
            <b>It does</b>
            <ul>
              <li>Send every request from Tor windows through Tor, so sites see a Tor exit address instead of yours.</li>
              <li>Resolve web addresses inside Tor (no DNS lookups from your computer).</li>
              <li>Open .onion services (v3 addresses are checked before connecting).</li>
              <li>Block all Tor-window traffic whenever Tor isn’t connected (kill switch); it never falls back to a direct connection.</li>
              <li>Keep cookies, cache and site data in memory only, separate from your other windows, and erase them when the last Tor window closes or on New identity.</li>
              <li>Stop WebRTC from using anything but the proxy, deny camera, microphone, location and notifications, and turn off search suggestions.</li>
            </ul>
          </div>
          <div>
            <b>It does not</b>
            <ul>
              <li>Give you Tor Browser’s protection. This is a Chromium browser: sites can fingerprint it and tell it apart from Tor Browser.</li>
              <li>Isolate sites from each other on separate circuits like Tor Browser does. Use New identity between unrelated activities.</li>
              <li>Hide who you are if you sign in, or type identifying information.</li>
              <li>Protect files you download and open outside the browser.</li>
            </ul>
            <p className="dim">If your safety depends on anonymity, use <b>Tor Browser</b> from torproject.org.</p>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="tor-log-head">
          <h2>Tor log</h2>
          <button className="btn" onClick={() => navigator.clipboard.writeText(logs.map((l) => `${new Date(l.t).toISOString()} [${l.level}] ${l.msg}`).join('\n'))}>Copy</button>
        </div>
        <p className="dim">Messages from tor (addresses are scrubbed by tor’s SafeLogging). Kept in memory only and never shown to websites.</p>
        <pre className="tor-log" ref={logRef}>
          {logs.length ? logs.slice(-300).map((l) => `${new Date(l.t).toLocaleTimeString()} [${l.level}] ${l.msg}`).join('\n') : 'Nothing yet.'}
        </pre>
      </section>
    </div>
  )
}
