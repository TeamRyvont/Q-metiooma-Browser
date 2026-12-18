import { runCommand } from '../commands'
import { useEffect, useState } from 'react'
import { useStore, updateSettings, toast, newTab } from '../store'
import { Icon, IconName, QouLogo } from '../icons'
import { engines } from '../url'
import type { Settings, ImportSource } from '../types'

const accents = ['#1a73e8', '#7c9b00', '#7c4dff', '#d01884', '#e8710a', '#1e8e3e', '#007b83', '#5f6368']

const sections: { id: string; label: string; icon: IconName }[] = [
  { id: 'appearance', label: 'Appearance', icon: 'palette' },
  { id: 'tabs', label: 'Tabs & performance', icon: 'tabs' },
  { id: 'search', label: 'Search engine', icon: 'search' },
  { id: 'startup', label: 'On startup', icon: 'window' },
  { id: 'import', label: 'Import & export', icon: 'import' },
  { id: 'privacy', label: 'Privacy and security', icon: 'shield' },
  { id: 'tor', label: 'Tor', icon: 'onion' },
  { id: 'panic', label: 'Ghost tabs & Panic Mode', icon: 'ghost' },
  { id: 'downloads', label: 'Downloads', icon: 'download' },
  { id: 'default', label: 'Default browser', icon: 'globe' },
  { id: 'shortcuts', label: 'Keyboard shortcuts', icon: 'keyboard' },
  { id: 'about', label: 'About Q-metiooma Browser', icon: 'info' }
]

function Toggle({ k, label, desc }: { k: keyof Settings; label: string; desc?: string }): React.JSX.Element {
  const v = useStore((s) => s.settings[k]) as boolean
  return (
    <label className="set-row">
      <div className="set-text">
        <div>{label}</div>
        {desc && <div className="set-desc">{desc}</div>}
      </div>
      <input type="checkbox" className="switch" checked={v} onChange={(e) => updateSettings({ [k]: e.target.checked } as Partial<Settings>)} />
    </label>
  )
}

function Select<T extends string | number>({ label, desc, value, options, onChange }: { label: string; desc?: string; value: T; options: [T, string][]; onChange: (v: T) => void }): React.JSX.Element {
  return (
    <div className="set-row">
      <div className="set-text">
        <div>{label}</div>
        {desc && <div className="set-desc">{desc}</div>}
      </div>
      <select value={String(value)} onChange={(e) => onChange(options.find((o) => String(o[0]) === e.target.value)![0])}>
        {options.map(([v, l]) => (
          <option key={String(v)} value={String(v)}>{l}</option>
        ))}
      </select>
    </div>
  )
}

function EnginesEditor(): React.JSX.Element {
  const list = useStore((s) => s.settings.customEngines)
  const current = useStore((s) => s.settings.searchEngine)
  const [name, setName] = useState('')
  const [keyword, setKeyword] = useState('')
  const [url, setUrl] = useState('')

  const problem = ((): string => {
    if (!name.trim() && !keyword && !url) return ''
    if (!name.trim()) return 'Give the engine a name'
    if (!/^[\w.@-]{1,20}$/.test(keyword)) return 'Keyword: one word, letters, digits, . @ - _'
    if (list.some((c) => c.keyword.toLowerCase() === keyword.toLowerCase())) return 'That keyword is already used'
    if (!url.includes('%s')) return 'Put %s in the URL where the search terms go'
    try {
      if (!/^https?:$/.test(new URL(url.replace(/%s/g, 'x')).protocol)) return 'The URL must start with https://'
    } catch {
      return 'That URL isn’t valid'
    }
    return ''
  })()
  const ready = !!name.trim() && !!keyword && !!url && !problem

  const add = (): void => {
    if (!ready) return
    const id = Math.random().toString(36).slice(2, 10).padEnd(6, '0')
    updateSettings({ customEngines: [...list, { id, name: name.trim(), keyword, url: url.trim() }] })
    setName('')
    setKeyword('')
    setUrl('')
    toast(`Added ${name.trim()}. Type “${keyword} ” in the address bar to use it.`)
  }
  const remove = (id: string): void => {
    updateSettings({ customEngines: list.filter((c) => c.id !== id), ...(current === 'custom:' + id ? { searchEngine: 'google' } : {}) })
  }

  return (
    <div className="set-sub">
      <h3>Your search engines</h3>
      <div className="set-desc">Type a keyword and a space in the address bar to search with one of these, e.g. “w volcano”.</div>
      {list.length > 0 && (
        <table className="engine-table">
          <tbody>
            {list.map((c) => (
              <tr key={c.id}>
                <td><b>{c.name}</b></td>
                <td><kbd>{c.keyword}</kbd></td>
                <td className="dim engine-url" title={c.url}>{c.url}</td>
                <td><button className="btn" onClick={() => remove(c.id)}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="engine-form">
        <input placeholder="Name (Wikipedia)" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <input placeholder="Keyword (w)" value={keyword} maxLength={20} onChange={(e) => setKeyword(e.target.value.trim())} />
        <input placeholder="URL with %s (https://en.wikipedia.org/w/index.php?search=%s)" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn primary" disabled={!ready} onClick={add}>Add</button>
      </div>
      {problem && <div className="set-desc warn-text">{problem}</div>}
    </div>
  )
}

function DohSettings(): React.JSX.Element {
  const s = useStore((st) => st.settings)
  const [custom, setCustom] = useState(s.dohCustom)
  const [bad, setBad] = useState(false)
  const saveCustom = async (): Promise<void> => {
    const ok: boolean = await window.qou.invoke('doh:validate', custom)
    setBad(!ok)
    if (ok) updateSettings({ dohCustom: custom, dohProvider: 'custom' })
  }
  return (
    <>
      <Select label="Secure DNS (DNS over HTTPS)"
        desc={s.dohMode === 'secure'
          ? 'Sites only load if the secure DNS server answers. Nothing falls back to your network’s DNS.'
          : s.dohMode === 'automatic'
            ? 'Uses secure DNS, and falls back to your network’s DNS if the server can’t be reached.'
            : 'Uses your computer’s DNS settings. Your network can see which sites you look up.'}
        value={s.dohMode}
        options={[['system', 'Off (use system DNS)'], ['automatic', 'On, with fallback'], ['secure', 'On, secure DNS only']]}
        onChange={(v) => updateSettings({ dohMode: v })} />
      {s.dohMode !== 'system' && (
        <Select label="Secure DNS provider" value={s.dohProvider}
          options={[['cloudflare', 'Cloudflare (1.1.1.1)'], ['google', 'Google Public DNS'], ['quad9', 'Quad9 (blocks known malware)'], ['custom', 'Custom']]}
          onChange={(v) => updateSettings({ dohProvider: v })} />
      )}
      {s.dohMode !== 'system' && s.dohProvider === 'custom' && (
        <div className="set-row">
          <div className="set-text">
            <div>Custom DoH server</div>
            <div className={`set-desc ${bad ? 'warn-text' : ''}`}>{bad ? 'Enter an https:// address, e.g. https://dns.example/dns-query' : 'A DNS-over-HTTPS template, e.g. https://dns.example/dns-query'}</div>
          </div>
          <input className="doh-input" value={custom} placeholder="https://…/dns-query" onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveCustom()} />
          <button className="btn" onClick={saveCustom}>Save</button>
        </div>
      )}
    </>
  )
}

function ExportSection(): React.JSX.Element {
  const run = async (what: 'all' | 'bookmarks-html'): Promise<void> => {
    const path: string | null = await window.qou.invoke('data:export', what)
    if (path) toast('Exported. The file is shown in its folder.')
  }
  return (
    <div className="set-sub">
      <h3>Export your data</h3>
      <div className="set-row">
        <div className="set-text">
          <div>Everything, as one JSON file</div>
          <div className="set-desc">Settings, bookmarks, history, workspaces and open tabs, per-site shields and permissions. Cookies, passwords and private windows are not included.</div>
        </div>
        <button className="btn" onClick={() => run('all')}>Export…</button>
      </div>
      <div className="set-row">
        <div className="set-text">
          <div>Bookmarks, as an HTML file</div>
          <div className="set-desc">The standard format Chrome, Edge, Firefox and Safari can import</div>
        </div>
        <button className="btn" onClick={() => run('bookmarks-html')}>Export…</button>
      </div>
    </div>
  )
}

function ImportSection(): React.JSX.Element {
  const [sources, setSources] = useState<ImportSource[] | null>(null)
  const [sel, setSel] = useState('')
  const [what, setWhat] = useState({ bookmarks: true, history: true })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    window.qou.invoke('import:sources').then((list: ImportSource[]) => {
      setSources(list)
      setSel(list[0]?.id ?? '')
    })
  }, [])

  const src = sources?.find((x) => x.id === sel)
  const run = async (): Promise<void> => {
    if (!src) return
    setBusy(true)
    const r: { ok: boolean; bookmarks?: number; history?: number; error?: string } = await window.qou.invoke('import:run', src.id, what)
    setBusy(false)
    updateSettings({ importPrompted: true })
    if (!r.ok) return toast(r.error || 'Import failed')
    const n = (x = 0): string => x.toLocaleString()
    toast(`Imported ${n(r.bookmarks)} bookmarks and ${n(r.history)} history entries from ${src.browser}`)
  }

  return (
    <section id="import" className="card">
      <h2>Import and export</h2>
      {sources === null ? (
        <div className="set-row"><div className="set-desc">Looking for other browsers…</div></div>
      ) : sources.length === 0 ? (
        <div className="set-row">
          <div className="set-text">
            <div>No other browsers found</div>
            <div className="set-desc">Chrome, Edge, Brave, Vivaldi, Opera, Chromium and Firefox profiles on this computer show up here</div>
          </div>
        </div>
      ) : (
        <>
          <Select label="Import from" value={sel} options={sources.map((x) => [x.id, `${x.browser} — ${x.profile}`] as [string, string])} onChange={setSel} />
          <div className="set-sub">
            <label className="check"><input type="checkbox" checked={what.bookmarks && !!src?.bookmarks} disabled={!src?.bookmarks} onChange={(e) => setWhat({ ...what, bookmarks: e.target.checked })} /> Bookmarks</label>
            <label className="check"><input type="checkbox" checked={what.history && !!src?.history} disabled={!src?.history} onChange={(e) => setWhat({ ...what, history: e.target.checked })} /> Browsing history <span className="set-desc">(the most recent 5,000 pages)</span></label>
            <div className="set-desc">Passwords, cookies and open tabs are never imported. Bookmarks you already have are skipped.</div>
            <button className="btn primary" disabled={busy || !src || (!what.bookmarks && !what.history)} onClick={run}>
              {busy ? 'Importing…' : 'Import'}
            </button>
          </div>
        </>
      )}
      <ExportSection />
    </section>
  )
}

export function SettingsPage(): React.JSX.Element {
  const s = useStore((st) => st.settings)
  const init = useStore((st) => st.init)
  const [filter, setFilter] = useState('')
  const [isDefault, setIsDefault] = useState<boolean | null>(null)
  const [clear, setClear] = useState({ history: true, cookies: false, cache: true })

  useEffect(() => {
    window.qou.invoke('app:is-default').then(setIsDefault)
  }, [])

  const show = (text: string): boolean => !filter || text.toLowerCase().includes(filter.toLowerCase())
  const jump = (id: string): void => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const mod = init.platform === 'darwin' ? '⌘' : 'Ctrl+'

  return (
    <div className="page settings-page">
      <aside className="page-side">
        <div className="page-brand"><QouLogo size={28} /><span>Settings</span></div>
        {sections.map((sec) => (
          <button key={sec.id} className="side-item" onClick={() => jump(sec.id)}>
            <Icon name={sec.icon} size={18} />
            <span>{sec.label}</span>
          </button>
        ))}
      </aside>
      <main className="page-main">
        <div className="page-search">
          <Icon name="search" size={18} />
          <input placeholder="Search settings" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>

        {show('appearance theme dark light accent color bookmarks home compact animations') && (
          <section id="appearance" className="card">
            <h2>Appearance</h2>
            <Select label="Theme" value={s.theme} options={[['system', 'Use system setting'], ['light', 'Light'], ['dark', 'Dark']]} onChange={(v) => updateSettings({ theme: v })} />
            <div className="set-row">
              <div className="set-text"><div>Accent color</div><div className="set-desc">Used for highlights, buttons and the focus ring</div></div>
              <div className="accent-row">
                {accents.map((c) => (
                  <button key={c} className={`accent ${s.accent === c ? 'on' : ''}`} style={{ background: c }} onClick={() => updateSettings({ accent: c })}>
                    {s.accent === c && <Icon name="check" size={14} />}
                  </button>
                ))}
              </div>
            </div>
            <Toggle k="showHomeButton" label="Show home button" />
            <Toggle k="showBookmarksBar" label="Show bookmarks bar" />
            <Toggle k="compactMode" label="Compact mode" desc="Smaller toolbar and tabs to give pages more room" />
            <Toggle k="animations" label="Animations" desc="Smooth transitions for tabs, menus and panels" />
            <Toggle k="forceDarkPages" label="Force dark mode on websites" desc="Applies a dark filter to pages that don't have a dark theme (reload pages to apply)" />
            <Select label="Home page" value={s.homepage === 'qou://newtab' ? 'newtab' : 'custom'} options={[['newtab', 'New Tab page'], ['custom', 'Custom address']]}
              onChange={(v) => updateSettings({ homepage: v === 'newtab' ? 'qou://newtab' : engines[s.searchEngine].home })} />
            {s.homepage !== 'qou://newtab' && (
              <div className="set-row">
                <div className="set-text"><div>Home page address</div></div>
                <input className="text-input" defaultValue={s.homepage} onBlur={(e) => updateSettings({ homepage: e.target.value || 'qou://newtab' })} />
              </div>
            )}
          </section>
        )}

        {show('tabs performance memory sleep vertical smooth scrolling duplicate') && (
          <section id="tabs" className="card">
            <h2>Tabs & performance</h2>
            <Toggle k="verticalTabs" label="Vertical tabs" desc="Show tabs in a sidebar on the left — great for many tabs" />
            <Select label="Memory saver" desc="Inactive tabs go to sleep to free memory. They reload when you return."
              value={s.tabSleepMinutes}
              options={[[0, 'Off'], [5, 'After 5 minutes'], [15, 'After 15 minutes'], [30, 'After 30 minutes'], [60, 'After 1 hour'], [240, 'After 4 hours']]}
              onChange={(v) => updateSettings({ tabSleepMinutes: v })} />
            <Toggle k="smoothScrolling" label="Smooth scrolling" desc="Takes effect after restarting Q-metiooma Browser" />
            <Toggle k="duplicateTabs" label="Notice duplicate tabs" desc="When you open a page that is already open, offer to switch to that tab" />
          </section>
        )}

        {show('search engine google bing duckduckgo suggestions custom keyword') && (
          <section id="search" className="card">
            <h2>Search engine</h2>
            <Select label="Search engine used in the address bar" value={s.searchEngine}
              options={[...Object.entries(engines).map(([k, v]) => [k, v.name] as [string, string]), ...s.customEngines.map((c) => ['custom:' + c.id, c.name] as [string, string])]}
              onChange={(v) => updateSettings({ searchEngine: v })} />
            <Toggle k="suggestions" label="Search suggestions" desc="Show suggestions from your search engine while typing in the address bar (not for your own engines)" />
            <EnginesEditor />
          </section>
        )}

        {show('startup restore continue new tab') && (
          <section id="startup" className="card">
            <h2>On startup</h2>
            <div className="radio-group">
              <label><input type="radio" checked={s.startup === 'restore'} onChange={() => updateSettings({ startup: 'restore' })} /> Continue where you left off</label>
              <label><input type="radio" checked={s.startup === 'newtab'} onChange={() => updateSettings({ startup: 'newtab' })} /> Open the New Tab page</label>
            </div>
          </section>
        )}

        {show('import export backup bookmarks history chrome edge firefox brave opera vivaldi') && <ImportSection />}

        {show('privacy security ad blocker tracker do not track clear history cookies cache https dns doh guard permissions') && (
          <section id="privacy" className="card">
            <h2>Privacy and security</h2>
            <Toggle k="adblock" label="Block ads and trackers" desc="Blocks ads, trackers and malicious scripts on every site (EasyList + EasyPrivacy). Turn it off for one site from the shield button." />
            <Toggle k="doNotTrack" label="Send “Do Not Track” and Global Privacy Control" desc="Asks websites not to track or sell your data" />
            <Toggle k="httpsOnly" label="HTTPS-only mode" desc="Load every site over a secure connection. If a site has no https, you’re asked before it loads over plain http. Tor windows always work this way." />
            <DohSettings />
            <div className="set-row">
              <div className="set-text">
                <div>Q-Guard</div>
                <div className="set-desc">Site permissions with expiry, permission activity, trackers blocked and memory per tab</div>
              </div>
              <button className="btn" onClick={() => newTab('qou://guard')}>Open</button>
            </div>
            <div className="set-sub">
              <h3>Clear browsing data</h3>
              <label className="check"><input type="checkbox" checked={clear.history} onChange={(e) => setClear({ ...clear, history: e.target.checked })} /> Browsing history</label>
              <label className="check"><input type="checkbox" checked={clear.cookies} onChange={(e) => setClear({ ...clear, cookies: e.target.checked })} /> Cookies and other site data <span className="set-desc">(signs you out of most sites)</span></label>
              <label className="check"><input type="checkbox" checked={clear.cache} onChange={(e) => setClear({ ...clear, cache: e.target.checked })} /> Cached images and files</label>
              <button className="btn primary" onClick={async () => { await window.qou.invoke('data:clear', clear); toast('Browsing data cleared') }}>Clear data</button>
            </div>
          </section>
        )}

        {show('tor onion anonymity bridges proxy circuit') && (
          <section id="tor" className="card">
            <h2>Tor</h2>
            <div className="set-row">
              <div className="set-text">
                <div>Tor windows</div>
                <div className="set-desc">Browse through the Tor network and open .onion sites. Bridges, circuits and logs are in the Tor Control Center. This is not Tor Browser: for strong anonymity, use Tor Browser.</div>
              </div>
              <button className="btn" onClick={() => window.qou.invoke('window:new', { tor: true })}>New Tor window</button>
            </div>
            <div className="set-row">
              <div className="set-text">
                <div>Tor Control Center</div>
                <div className="set-desc">Connection status, New identity, circuits, bridges and the tor log</div>
              </div>
              <button className="btn" onClick={() => newTab('qou://tor')}>Open</button>
            </div>
            <Toggle k="torAutoReconnect" label="Reconnect to Tor automatically" desc="If tor stops unexpectedly while a Tor window is open, start it again" />
          </section>
        )}

        {show('ghost tabs panic mode emergency isolation private') && (
          <section id="panic" className="card">
            <h2>Ghost tabs &amp; Panic Mode</h2>
            <div className="set-row">
              <div>
                <div>Ghost tabs</div>
                <div className="set-desc">A tab with its own cookies, storage and cache, kept apart from every other tab and erased when it closes. Ghost tabs are not saved in history or in the restored session. Use one to sign in to a second account, or to look at a site without it seeing your other cookies.</div>
              </div>
              <button className="btn" onClick={() => runCommand('new-ghost-tab')}>New ghost tab</button>
            </div>
            <div className="set-row">
              <div>
                <div>Panic Mode</div>
                <div className="set-desc">One press of Ctrl+Alt+Shift+P (or Panic Mode in the menu) does everything switched on below, at once and without asking.</div>
              </div>
              <button className="btn" onClick={() => runCommand('panic')}>Run now</button>
            </div>
            <Toggle k="panicClosePrivate" label="Close Incognito and Tor windows" desc="Their cookies, storage and Tor cache are cleared" />
            <Toggle k="panicCloseGhost" label="Close ghost tabs" desc="Their data is erased" />
            <Toggle k="panicRevokeTemporary" label="End temporary site permissions" desc="Grants for an hour or until quit; permanent decisions stay" />
            <Toggle k="panicStopTor" label="Disconnect Tor" />
            <Toggle k="panicMuteAll" label="Mute every tab" />
            <Toggle k="panicClearCache" label="Clear the cache of normal windows" desc="Cookies, history and passwords are kept" />
            <Toggle k="panicQuit" label="Quit the browser afterwards" desc="Normal windows are restored next time, as usual" />
          </section>
        )}

        {show('downloads location ask save') && (
          <section id="downloads" className="card">
            <h2>Downloads</h2>
            <Toggle k="askDownloadLocation" label="Ask where to save each file before downloading" desc="Otherwise files are saved to your Downloads folder" />
          </section>
        )}

        {show('default browser') && (
          <section id="default" className="card">
            <h2>Default browser</h2>
            <div className="set-row">
              <div className="set-text">
                <div>{isDefault ? 'Q-metiooma Browser is your default browser' : 'Make Q-metiooma Browser your default browser'}</div>
                <div className="set-desc">Links you open from other apps will open in Q-metiooma Browser</div>
              </div>
              {!isDefault && !init.portable && <button className="btn primary" onClick={async () => setIsDefault(await window.qou.invoke('app:set-default'))}>Make default</button>}
              {init.portable && <span className="set-desc">Not available in portable mode</span>}
            </div>
          </section>
        )}

        {show('keyboard shortcuts keys') && (
          <section id="shortcuts" className="card">
            <h2>Keyboard shortcuts</h2>
            <div className="shortcut-grid">
              {[
                ['New tab', `${mod}T`], ['Close tab', `${mod}W`], ['Reopen closed tab', `${mod}Shift+T`], ['Next / previous tab', `${mod}Tab / ${mod}Shift+Tab`],
                ['Jump to tab 1–8', `${mod}1…8`], ['Command palette', `${mod}K`], ['Split view', `${mod}\\`], ['Address bar', `${mod}L`],
                ['Find in page', `${mod}F`], ['Bookmark page', `${mod}D`], ['History', `${mod}H`], ['Downloads', `${mod}J`],
                ['Zoom in / out / reset', `${mod}+ / ${mod}- / ${mod}0`], ['Screenshot', `${mod}Shift+S`], ['Incognito window', `${mod}Shift+N`], ['Tor window', 'Alt+Shift+N'], ['Ghost tab', 'Alt+Shift+G'], ['Panic Mode', `${mod}Alt+Shift+P`], ['Developer tools', 'F12'],
                ['Full screen', 'F11'], ['Reload / hard reload', `${mod}R / ${mod}Shift+R`], ['Reader mode', 'F9']
              ].map(([a, b]) => (
                <div key={a} className="sc-row"><span>{a}</span><kbd>{b}</kbd></div>
              ))}
            </div>
          </section>
        )}

        {show('about version q-metiooma browser chromium') && (
          <section id="about" className="card about">
            <QouLogo size={56} />
            <div>
              <h2>Q-metiooma Browser</h2>
              <div className="set-desc">Version {init.version} • Chromium {init.chrome} • Electron {init.electron}</div>
              <div className="set-desc">A fast, private, modern browser.</div>
              <div className="set-desc">Based on Qou by Ryvont · MIT licensed</div>
              {init.portable && <div className="set-desc">Portable mode: all data is kept in {init.portable}</div>}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
