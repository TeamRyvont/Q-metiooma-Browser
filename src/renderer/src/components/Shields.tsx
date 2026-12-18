import { useEffect, useState } from 'react'
import { useStore, setUi, siteKey, setSiteShields, updateSettings, reload, toast, newTab } from '../store'
import { Icon } from '../icons'
import { NetworkSection } from './Network'

const PERMISSIONS: { id: string; label: string }[] = [
  { id: 'media', label: 'Camera & microphone' },
  { id: 'geolocation', label: 'Location' },
  { id: 'notifications', label: 'Notifications' }
]
const EXTRA_LABELS: Record<string, string> = {
  'clipboard-read': 'Clipboard',
  'display-capture': 'Screen sharing',
  midi: 'MIDI devices',
  midiSysex: 'MIDI devices',
  hid: 'HID devices',
  serial: 'Serial ports',
  usb: 'USB devices',
  'idle-detection': 'Idle detection'
}

function originOf(url: string): string {
  try {
    return new URL(url).origin
  } catch {
    return ''
  }
}

/** The shield button's panel: this site's blocking, pop-up and permission settings. */
export function ShieldsPanel(): React.JSX.Element | null {
  const open = useStore((s) => s.ui.shields)
  const tab = useStore((s) => s.tabs.find((t) => t.id === s.activeId))
  const adblock = useStore((s) => s.settings.adblock)
  const allShields = useStore((s) => s.shields)
  const incognito = useStore((s) => s.init.incognito)
  const url = tab?.url ?? ''
  const key = siteKey(url)
  const origin = originOf(url)
  const [perms, setPerms] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (!open || !key || incognito) return
    let alive = true
    window.qou.invoke('site:permissions', origin).then((p: Record<string, boolean>) => alive && setPerms(p))
    return () => {
      alive = false
    }
  }, [open, key, origin, incognito])

  if (!open || !tab) return null

  const globalRow = (
    <label className="sh-row">
      <span className="sh-label">
        <span>Ad blocker on all sites</span>
        <span className="sh-desc">EasyList and EasyPrivacy filters</span>
      </span>
      <input type="checkbox" className="switch" checked={adblock} onChange={(e) => updateSettings({ adblock: e.target.checked })} />
    </label>
  )

  if (!key) {
    return (
      <div className="popover shields-panel" onMouseDown={(e) => e.stopPropagation()}>
        <div className="sh-head">
          <div className="sh-icon"><Icon name="shield" size={20} /></div>
          <div>
            <div className="sh-host">Shields</div>
            <div className="sh-sub">Site settings are available on web pages</div>
          </div>
        </div>
        {globalRow}
      </div>
    )
  }

  const site = allShields[key] ?? {}
  const adsBlocked = adblock && site.adblock !== false
  const popupsAllowed = site.popups !== false
  const extra = Object.keys(perms).filter((p) => !PERMISSIONS.some((x) => x.id === p) && EXTRA_LABELS[p])
  const permRows = [...PERMISSIONS, ...extra.map((id) => ({ id, label: EXTRA_LABELS[id] }))]

  const setAds = async (on: boolean): Promise<void> => {
    await setSiteShields(key, { adblock: on })
    reload(tab.id)
  }
  const setPerm = (id: string, v: string): void => {
    const value = v === 'allow' ? true : v === 'block' ? false : null
    window.qou.invoke('site:set-permission', origin, id, value)
    setPerms((p) => {
      const next = { ...p }
      if (value === null) delete next[id]
      else next[id] = value
      return next
    })
  }
  const clearData = async (): Promise<void> => {
    if (!window.confirm(`Delete cookies and site data for ${key}? This signs you out of the site.`)) return
    await window.qou.invoke('site:clear-data', origin, incognito)
    toast(`Cookies and site data cleared for ${key}`)
    reload(tab.id)
  }

  return (
    <div className="popover shields-panel" onMouseDown={(e) => e.stopPropagation()}>
      <div className="sh-head">
        <div className={`sh-icon ${adsBlocked ? 'up' : 'down'}`}><Icon name={adsBlocked ? 'shield' : 'shieldOff'} size={20} /></div>
        <div>
          <div className="sh-host">{key}</div>
          <div className="sh-sub">{!adblock ? 'The ad blocker is off on all sites' : adsBlocked ? 'Shields are up' : 'Shields are down for this site'}</div>
        </div>
      </div>

      <div className="sh-stat">
        <b>{adsBlocked ? tab.blocked : 0}</b>
        <span>ads and trackers blocked on this page</span>
      </div>
      <NetworkSection wcId={tab.wcId} />

      <label className={`sh-row ${!adblock ? 'disabled' : ''}`}>
        <span className="sh-label">
          <span>Block ads and trackers</span>
          <span className="sh-desc">{adblock ? 'Turning this off reloads the page' : 'Turn on the ad blocker below first'}</span>
        </span>
        <input type="checkbox" className="switch" disabled={!adblock} checked={adsBlocked} onChange={(e) => setAds(e.target.checked)} />
      </label>
      <label className="sh-row">
        <span className="sh-label">
          <span>Allow pop-up windows</span>
          <span className="sh-desc">Sign-in and payment windows open as pop-ups</span>
        </span>
        <input type="checkbox" className="switch" checked={popupsAllowed} onChange={(e) => setSiteShields(key, { popups: e.target.checked })} />
      </label>

      {!incognito && (
        <div className="sh-perms">
          <div className="sh-section">Permissions</div>
          {permRows.map((p) => (
            <div key={p.id} className="sh-perm">
              <span>{p.label}</span>
              <select value={perms[p.id] === true ? 'allow' : perms[p.id] === false ? 'block' : 'ask'} onChange={(e) => setPerm(p.id, e.target.value)}>
                <option value="ask">Ask</option>
                <option value="allow">Allow</option>
                <option value="block">Block</option>
              </select>
            </div>
          ))}
        </div>
      )}

      {globalRow}

      <div className="sh-foot">
        <button className="btn" onClick={clearData}><Icon name="trash" size={16} /> Clear site data</button>
        <button className="btn" onClick={() => { setUi({ shields: false }); newTab('qou://guard') }}>Q-Guard</button>
        <button className="btn" onClick={() => setUi({ shields: false })}>Done</button>
      </div>
    </div>
  )
}
