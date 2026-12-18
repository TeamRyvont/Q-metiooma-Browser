import { useEffect, useRef, useState } from 'react'
import { useStore, getState, setUi, goBack, goForward, reload, stop, goHome, toggleSplit, toggleReader, siteKey } from '../store'
import { Icon } from '../icons'
import { Omnibox } from './Omnibox'
import { AppMenu, DownloadsBubble } from './Overlays'
import { ShieldsPanel } from './Shields'
import { isInternal, isOnionUrl } from '../url'
import { TorBadge } from './Tor'

export function Toolbar({ asTitlebar = false }: { asTitlebar?: boolean }): React.JSX.Element {
  const tab = useStore((s) => s.tabs.find((t) => t.id === s.activeId))
  const showHome = useStore((s) => s.settings.showHomeButton)
  const adblock = useStore((s) => s.settings.adblock)
  const split = useStore((s) => s.split)
  const downloads = useStore((s) => s.downloads)
  const ui = useStore((s) => s.ui)
  const incognito = useStore((s) => s.init.incognito)
  const tor = useStore((s) => s.init.tor)
  const platform = useStore((s) => s.init.platform)
  const key = siteKey(tab?.url ?? '')
  const siteOff = useStore((s) => !!key && s.shields[key]?.adblock === false)
  const shieldsUp = adblock && !siteOff
  const isWeb = !!tab && /^https?:/i.test(tab.url) && !tab.error && !tab.crashed

  const internalOverWeb = !!tab && isInternal(tab.url) && tab.hasWeb
  const canBack = !!tab && (tab.canBack || internalOverWeb || (!!tab.fromInternal && !isInternal(tab.url)))
  const canFwd = !!tab && tab.canFwd
  const loading = !!tab?.loading && !isInternal(tab.url)

  const active = downloads.filter((d) => d.state === 'progressing')
  const progress = active.length ? active.reduce((a, d) => a + d.received, 0) / Math.max(1, active.reduce((a, d) => a + d.total, 0)) : 0
  const showDownloads = downloads.length > 0

  return (
    <div className={`toolbar ${asTitlebar ? 'as-titlebar' : ''} ${asTitlebar && platform === 'darwin' ? 'mac' : ''}`}>
      <div className="nav-buttons">
        <button className="tb-btn" title="Back (Alt+Left)" disabled={!canBack} onClick={() => goBack()}>
          <Icon name="back" />
        </button>
        <button className="tb-btn" title="Forward (Alt+Right)" disabled={!canFwd} onClick={() => goForward()}>
          <Icon name="forward" />
        </button>
        <button className={`tb-btn reload-btn ${loading ? 'is-loading' : ''}`} title={loading ? 'Stop' : 'Reload (Ctrl+R)'}
          onClick={(e) => (loading ? stop() : reload(undefined, e.shiftKey))}>
          <Icon name={loading ? 'close' : 'reload'} />
        </button>
        {showHome && (
          <button className="tb-btn" title="Home" onClick={() => goHome()}>
            <Icon name="home" />
          </button>
        )}
      </div>

      <div className="omni-wrap">
        <Omnibox />
        <LoadBar loading={loading} />
        {ui.siteInfo && <SiteInfo />}
      </div>

      <div className="tb-actions">
        {isWeb && (
          <button className={`tb-btn ${tab?.reader ? 'toggled' : ''}`} title={tab?.reader ? 'Exit reader mode (F9)' : 'Reader mode (F9)'} onClick={() => toggleReader()}>
            <Icon name="reader" />
          </button>
        )}
        {!tor && <button className={`tb-btn shield ${shieldsUp ? 'on' : 'off'} ${ui.shields ? 'toggled' : ''}`}
          title={!adblock ? 'Ad blocker off — site settings' : siteOff ? 'Shields down on this site' : `Shields up — ${tab?.blocked ?? 0} blocked on this page`}
          onClick={() => setUi({ shields: !ui.shields, menu: false, downloads: false, siteInfo: false, workspaces: false })}>
          <Icon name={shieldsUp ? 'shield' : 'shieldOff'} />
          {shieldsUp && (tab?.blocked ?? 0) > 0 && <span className="badge pop" key={tab?.blocked}>{tab!.blocked > 99 ? '99+' : tab!.blocked}</span>}
        </button>}
        <button className={`tb-btn ${split ? 'toggled' : ''}`} title="Split view (Ctrl+\)" onClick={toggleSplit}>
          <Icon name="split" />
        </button>
        {showDownloads && (
          <button className={`tb-btn dl-btn ${ui.downloads ? 'toggled' : ''} ${active.length ? 'active' : ''}`} title="Downloads"
            onClick={() => setUi({ downloads: !ui.downloads, menu: false, siteInfo: false, shields: false, workspaces: false })}>
            {active.length > 0 && (
              <svg className="dl-ring" viewBox="0 0 36 36">
                <circle cx="18" cy="18" r="15" className="track" />
                <circle cx="18" cy="18" r="15" className="bar" style={{ strokeDashoffset: 94.25 * (1 - progress) }} />
              </svg>
            )}
            <Icon name="download" />
          </button>
        )}
        <TorBadge />
        {incognito && !tor && (
          <div className="incognito-badge" title="You're browsing privately">
            <Icon name="incognito" size={18} />
            <span>Incognito</span>
          </div>
        )}
        <button className={`tb-btn ${ui.menu ? 'toggled' : ''}`} title="Customize and control Q-metiooma Browser"
          onClick={() => setUi({ menu: !ui.menu, downloads: false, siteInfo: false, shields: false, workspaces: false })}>
          <Icon name="more" />
        </button>
        <AppMenu />
        <DownloadsBubble />
        <ShieldsPanel />
      </div>
      {asTitlebar && platform !== 'darwin' && <div className="caption-space" />}
    </div>
  )
}

/** Thin progress line under the address bar that eases forward while loading. */
function LoadBar({ loading }: { loading: boolean }): React.JSX.Element {
  const [p, setP] = useState(0)
  const [visible, setVisible] = useState(false)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  useEffect(() => {
    if (timer.current) clearInterval(timer.current)
    if (loading) {
      setVisible(true)
      setP(0.08)
      timer.current = setInterval(() => setP((x) => x + (0.9 - x) * 0.08), 120)
    } else if (visible) {
      setP(1)
      const t = setTimeout(() => {
        setVisible(false)
        setP(0)
      }, 350)
      return () => clearTimeout(t)
    }
    return () => {
      if (timer.current) clearInterval(timer.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])
  return <div className={`load-bar ${visible ? 'show' : ''}`} style={{ transform: `scaleX(${p})` }} />
}

function SiteInfo(): React.JSX.Element {
  const tab = useStore((s) => s.tabs.find((t) => t.id === s.activeId))
  const adblock = useStore((s) => s.settings.adblock)
  const tor = useStore((s) => s.init.tor)
  if (!tab) return <></>
  const url = tab.url
  const onion = isOnionUrl(url)
  const secure = url.startsWith('https://') || onion
  const internal = isInternal(url)
  let host = ''
  try {
    host = new URL(url).hostname
  } catch {
    host = url
  }
  return (
    <div className="popover site-info" onMouseDown={(e) => e.stopPropagation()}>
      <div className="si-head">
        <div className={`si-icon ${secure || internal ? 'ok' : 'warn'}`}>
          <Icon name={secure || internal ? 'lock' : 'warning'} size={18} />
        </div>
        <div>
          <div className="si-host">{internal ? 'Q-metiooma Browser' : host}</div>
          <div className="si-sub">
            {internal ? 'This is a secure Q-metiooma Browser page' : onion ? 'Onion service — encrypted end to end by Tor' : secure ? 'Connection is secure' : 'Your connection to this site is not secure'}
          </div>
        </div>
      </div>
      {!internal && (
        <>
          <p className="si-text">
            {onion
              ? 'You reached this site inside the Tor network. Its address is its key, so the connection is encrypted and authenticated without a certificate. That doesn’t mean the site itself is trustworthy.'
              : secure
              ? 'Your information (for example, passwords or credit card numbers) is private when it is sent to this site.'
              : 'You should not enter any sensitive information on this site (for example, passwords or credit cards), because it could be stolen by attackers.'}
          </p>
          {tor ? (
            <div className="si-row">
              <Icon name="onion" size={18} />
              <span>Routed through</span>
              <b>Tor</b>
            </div>
          ) : (
            <div className="si-row">
              <Icon name="shield" size={18} />
              <span>Trackers & ads blocked</span>
              <b>{adblock ? tab.blocked : 'Off'}</b>
            </div>
          )}
          <div className="si-row">
            <Icon name="search" size={18} />
            <span>Zoom</span>
            <b>{Math.round(Math.pow(1.2, tab.zoom) * 100)}%</b>
          </div>
          <div className="si-row">
            <Icon name={tab.muted ? 'volumeOff' : 'volume'} size={18} />
            <span>Sound</span>
            <b>{tab.muted ? 'Muted' : 'Allowed'}</b>
          </div>
        </>
      )}
      <button className="btn" onClick={() => setUi({ siteInfo: false })}>Done</button>
    </div>
  )
}

export function useOutsideClose(): void {
  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      const t = e.target as HTMLElement
      if (t.closest('.popover, .tb-btn, .omni-chip, .app-menu, .palette, .ws-chip')) return
      const ui = getState().ui
      if (ui.menu || ui.downloads || ui.siteInfo || ui.shields || ui.workspaces) {
        setUi({ menu: false, downloads: false, siteInfo: false, shields: false, workspaces: false })
      }
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [])
}
