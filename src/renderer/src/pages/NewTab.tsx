import { AnalogClock } from '../components/Clock'
import { useEffect, useState } from 'react'
import { useStore, navigate, updateSettings } from '../store'
import { Omnibox } from '../components/Omnibox'
import { Icon, QouLogo } from '../icons'
import { faviconFallback, hostOf, tileIcon } from '../url'
import type { HistoryEntry, Settings } from '../types'
import { openTorCenter, torStateLabel } from '../components/Tor'

const wallpapers: Settings['newTabWallpaper'][] = ['mono', 'aurora', 'sunset', 'ocean', 'plain']

const DEFAULT_TILES = [
  { url: 'https://www.youtube.com', title: 'YouTube' },
  { url: 'https://mail.google.com', title: 'Gmail' },
  { url: 'https://www.wikipedia.org', title: 'Wikipedia' },
  { url: 'https://github.com', title: 'GitHub' },
  { url: 'https://www.reddit.com', title: 'Reddit' },
  { url: 'https://x.com', title: 'X' },
  { url: 'https://www.instagram.com', title: 'Instagram' },
  { url: 'https://chatgpt.com', title: 'ChatGPT' }
]

/** Page titles are long and repetitive; a tile only has room for the gist. */
function shortTitle(title: string | undefined, url: string): string {
  const first = (title ?? '').split(/\s[-|\u00b7\u2013\u2014]\s/)[0].trim()
  const text = first || title?.trim() || hostOf(url)
  return text.length > 28 ? text.slice(0, 27).trimEnd() + '\u2026' : text
}

export function NewTab({ tabId }: { tabId: string }): React.JSX.Element {
  const settings = useStore((s) => s.settings)
  const bookmarks = useStore((s) => s.bookmarks)
  const incognito = useStore((s) => s.init.incognito)
  const torWindow = useStore((s) => s.init.tor)
  const tor = useStore((s) => s.tor)
  const [top, setTop] = useState<HistoryEntry[]>([])
  const [customize, setCustomize] = useState(false)

  useEffect(() => {
    if (!incognito) window.qou.invoke('history:top').then(setTop)
  }, [incognito])

  if (torWindow) {
    const live = tor.state === 'ready' && !tor.killSwitch
    return (
      <div className="ntp incognito-ntp tor-ntp">
        <div className="incog-hero">
          <Icon name="onion" size={72} />
          <h1>Tor window</h1>
          <p>
            Pages in this window go through the Tor network: sites see a Tor exit address instead of yours, addresses are looked up inside Tor,
            and .onion sites work. Searches use DuckDuckGo. Nothing from this window is saved, and if Tor disconnects every request is blocked.
          </p>
          <div className={`tor-ntp-status ${live ? 'ok' : tor.state === 'error' ? 'bad' : 'busy'}`}>
            <span className="dot" />
            {torStateLabel(tor)}
            {!live && tor.state !== 'off' && tor.state !== 'error' && <span className="dim"> — {tor.summary}</span>}
            <button className="link" onClick={() => openTorCenter()}>Control Center</button>
          </div>
          <div className="ntp-search incog-search"><Omnibox variant="ntp" /></div>
          <div className="incog-cols">
            <div>
              <b>Tor mode protects:</b>
              <ul><li>Your IP address from the sites you visit</li><li>Your DNS lookups from your network</li><li>Which sites you visit, from your internet provider</li></ul>
            </div>
            <div>
              <b>It is not Tor Browser:</b>
              <ul><li>Sites can still fingerprint this browser</li><li>Signing in identifies you</li><li>For strong anonymity, use Tor Browser</li></ul>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (incognito) {
    return (
      <div className="ntp incognito-ntp">
        <div className="incog-hero">
          <Icon name="incognito" size={72} />
          <h1>You’ve gone Incognito</h1>
          <p>Others who use this device won’t see your activity, so you can browse more privately. Q-metiooma Browser won’t save your browsing history, cookies and site data, or information entered in forms.</p>
          <div className="incog-cols">
            <div>
              <b>Q-metiooma Browser won’t save:</b>
              <ul><li>Your browsing history</li><li>Cookies and site data</li><li>Information entered in forms</li></ul>
            </div>
            <div>
              <b>Your activity might still be visible to:</b>
              <ul><li>Websites you visit</li><li>Your employer or school</li><li>Your internet service provider</li></ul>
            </div>
          </div>
          <div className="ntp-search incog-search"><Omnibox variant="ntp" /></div>
        </div>
      </div>
    )
  }

  const shortcuts = [
    ...bookmarks.slice(0, 4).map((b) => ({ url: b.url, title: b.title, favicon: b.favicon as string | undefined })),
    ...top.map((h) => ({ url: h.url, title: h.title, favicon: h.favicon as string | undefined })),
    ...DEFAULT_TILES.map((d) => ({ ...d, favicon: undefined as string | undefined }))
  ]
    .filter((t, i, arr) => arr.findIndex((x) => hostOf(x.url) === hostOf(t.url)) === i)
    .slice(0, 6)


  return (
    <div className={`ntp wp-${settings.newTabWallpaper}`}>
      <div className="ntp-bg">
        <div className="blob b1" />
        <div className="blob b2" />
        <div className="blob b3" />
      </div>
      <div className="ntp-content">
        {settings.showClock && (
          <div className="ntp-clock">
            <AnalogClock />
          </div>
        )}

        <div className="ntp-logo">
          <QouLogo size={56} plate={false} color="var(--brand)" />
          <span>Q-metiooma Browser</span>
        </div>

        <div className="ntp-search">
          <Omnibox variant="ntp" />
        </div>

        <div className="tiles">
          {shortcuts.map((t) => (
            <button key={t.url} className="tile" onClick={() => navigate(tabId, t.url)} title={t.url}>
              {/* Known sites get their bundled vector app icon; others their favicon on a plain tile. */}
              <span className={`tile-icon ${tileIcon(t.url) ? 'app' : ''}`}>
                <img src={tileIcon(t.url) || t.favicon || faviconFallback(t.url)} alt="" draggable={false} onError={(e) => ((e.target as HTMLImageElement).src = faviconFallback(t.url))} />
              </span>
              <span className="tile-label">{shortTitle(t.title, t.url)}</span>
            </button>
          ))}
        </div>
      </div>
      <button className="ntp-customize" onClick={() => setCustomize(!customize)}>
        <Icon name="palette" size={18} />
        <span>Customize</span>
      </button>
      {customize && (
        <div className="ntp-panel popover">
          <div className="pop-title"><span>Customize this page</span></div>
          <div className="label">Background</div>
          <div className="wp-grid">
            {wallpapers.map((w) => (
              <button key={w} className={`wp-swatch wp-${w} ${settings.newTabWallpaper === w ? 'on' : ''}`} onClick={() => updateSettings({ newTabWallpaper: w })}>
                <span>{w}</span>
              </button>
            ))}
          </div>
          <label className="switch-row">
            <span>Show clock</span>
            <input type="checkbox" className="switch" checked={settings.showClock} onChange={(e) => updateSettings({ showClock: e.target.checked })} />
          </label>
          <label className="switch-row">
            <span>Show bookmarks bar</span>
            <input type="checkbox" className="switch" checked={settings.showBookmarksBar} onChange={(e) => updateSettings({ showBookmarksBar: e.target.checked })} />
          </label>
        </div>
      )}
    </div>
  )
}
