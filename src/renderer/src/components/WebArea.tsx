import { useEffect, useMemo, useRef, useState } from 'react'
import type { WebviewTag } from 'electron'
import {
  useStore, getState, setState, setUi, getTab, updateTab, registerWebview, unregisterWebview, markReady, reload, navigate, goBack
} from '../store'
import { isInternal, hostOf } from '../url'
import type { Tab } from '../types'
import { InternalPage } from '../pages/InternalPage'
import { Icon } from '../icons'
import { ReaderLayer } from './Reader'
import { TorGate } from './Tor'

const DARK_CSS = `html{filter:invert(.92) hue-rotate(180deg)!important;background:#fff!important}
img,video,picture,canvas,iframe,svg image,[style*="background-image"]{filter:invert(1) hue-rotate(180deg)!important}`

type Slot = 'full' | 'left' | 'right' | 'hidden'

export function WebArea(): React.JSX.Element {
  const tabs = useStore((s) => s.tabs)
  const activeId = useStore((s) => s.activeId)
  const split = useStore((s) => s.split)
  const [ratio, setRatio] = useState(0.5)
  const [dragging, setDragging] = useState(false)
  const areaRef = useRef<HTMLDivElement>(null)

  // Stable DOM order: moving a <webview> in the DOM reloads it, so never reorder.
  const ordered = useMemo(() => [...tabs].sort((a, b) => a.seq - b.seq), [tabs])

  const slotFor = (t: Tab): Slot => {
    if (split) return t.id === split.a ? 'left' : t.id === split.b ? 'right' : 'hidden'
    return t.id === activeId ? 'full' : 'hidden'
  }

  const startDrag = (e: React.PointerEvent): void => {
    e.preventDefault()
    setDragging(true)
    const rect = areaRef.current!.getBoundingClientRect()
    const move = (ev: PointerEvent): void => setRatio(Math.min(0.8, Math.max(0.2, (ev.clientX - rect.left) / rect.width)))
    const up = (): void => {
      setDragging(false)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <div className={`web-area ${split ? 'is-split' : ''}`} ref={areaRef} style={{ ['--split' as string]: `${ratio * 100}%` }}>
      {ordered.map((t) => (
        <TabView key={t.id} tab={t} slot={slotFor(t)} focused={t.id === activeId} />
      ))}
      {split && (
        <div className="split-divider" onPointerDown={startDrag} onDoubleClick={() => setRatio(0.5)}>
          <div className="split-handle" />
        </div>
      )}
      {dragging && <div className="drag-shield" />}
      <TorGate />
      <StatusBubble />
    </div>
  )
}

function StatusBubble(): React.JSX.Element | null {
  const url = useStore((s) => s.ui.statusUrl)
  const [shown, setShown] = useState('')
  useEffect(() => {
    if (url) setShown(url)
  }, [url])
  return <div className={`status-bubble ${url ? 'show' : ''}`}>{shown}</div>
}

function TabView({ tab, slot, focused }: { tab: Tab; slot: Slot; focused: boolean }): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const partition = useStore((s) => s.init.partition)
  const incognito = useStore((s) => s.init.incognito)
  const tor = useStore((s) => s.init.tor)
  // Tor tabs wait until tor has connected once (the kill switch would block them anyway).
  const torHold = useStore((s) => s.init.tor && !s.torSeenReady)
  const wantWeb = tab.hasWeb && !tab.sleeping && !torHold

  useEffect(() => {
    if (!wantWeb || !hostRef.current) return
    const id = tab.id
    const el = document.createElement('webview') as WebviewTag
    el.setAttribute('partition', getTab(id)?.ghost || partition)
    el.setAttribute('allowpopups', '')
    el.setAttribute('webpreferences', 'contextIsolation=yes, spellcheck=yes')
    el.setAttribute('src', getTab(id)?.webUrl || 'about:blank')
    registerWebview(id, el)

    const offs: (() => void)[] = []
    const on = <E extends Event>(name: string, fn: (e: E) => void): void => {
      const h = fn as EventListener
      el.addEventListener(name, h)
      offs.push(() => el.removeEventListener(name, h))
    }
    const nav = (): Partial<Tab> => ({ canBack: el.canGoBack(), canFwd: el.canGoForward() })
    const isActive = (): boolean => getState().activeId === id
    let first = true

    on('dom-ready', () => {
      markReady(id)
      const t = getTab(id)
      if (first && t) {
        first = false
        if (t.zoom) el.setZoomLevel(t.zoom)
        if (t.muted) el.setAudioMuted(true)
        updateTab(id, { wcId: el.getWebContentsId() })
      }
      if (getState().settings.forceDarkPages) el.insertCSS(DARK_CSS).catch(() => {})
    })
    on('did-start-loading', () => updateTab(id, { loading: true }))
    // A new page starts with nothing blocked; the count only rises as requests are blocked.
    on<Electron.DidStartNavigationEvent>('did-start-navigation', (e) => {
      if (e.isMainFrame && !e.isInPlace) updateTab(id, { blocked: 0 })
    })
    on('did-stop-loading', () => updateTab(id, { loading: false, ...nav() }))
    on<Electron.DidNavigateEvent>('did-navigate', (e) => {
      const t = getTab(id)
      const sameHost = t && hostOf(t.webUrl) === hostOf(e.url)
      updateTab(id, {
        url: e.url,
        webUrl: e.url,
        error: undefined,
        httpsFallback: undefined,
        crashed: false,
        favicon: sameHost ? t?.favicon : undefined,
        reader: undefined,
        ...nav()
      })
      if (!incognito && !getTab(id)?.ghost) window.qou.invoke('history:add', { url: e.url, title: el.getTitle(), favicon: sameHost ? t?.favicon : undefined })
    })
    on<Electron.DidNavigateInPageEvent>('did-navigate-in-page', (e) => {
      if (!e.isMainFrame) return
      updateTab(id, { url: e.url, webUrl: e.url, ...nav() })
      if (!incognito && !getTab(id)?.ghost) window.qou.invoke('history:add', { url: e.url, title: el.getTitle() })
    })
    on<Electron.PageTitleUpdatedEvent>('page-title-updated', (e) => {
      const t = getTab(id)
      if (!t || isInternal(t.url)) return
      updateTab(id, { title: e.title })
      if (!incognito && !getTab(id)?.ghost) window.qou.invoke('history:update', { url: el.getURL(), title: e.title })
    })
    on<Electron.PageFaviconUpdatedEvent>('page-favicon-updated', (e) => {
      const fav = e.favicons?.[0]
      // A Tor window's UI may not fetch anything from the web, favicons included.
      if (!fav || tor) return
      updateTab(id, { favicon: fav })
      if (!incognito && !getTab(id)?.ghost) window.qou.invoke('history:update', { url: el.getURL(), favicon: fav })
    })
    on<Electron.DidFailLoadEvent>('did-fail-load', (e) => {
      if (!e.isMainFrame || e.errorCode === -3) return
      updateTab(id, { loading: false, error: { code: e.errorCode, desc: e.errorDescription, url: e.validatedURL }, title: hostOf(e.validatedURL) || 'Error' })
    })
    on('render-process-gone', () => updateTab(id, { crashed: true, loading: false }))
    on('media-started-playing', () => updateTab(id, { audible: true }))
    on('media-paused', () => updateTab(id, { audible: false }))
    on<Electron.FoundInPageEvent>('found-in-page', (e) => {
      if (isActive()) setUi({ findResult: { active: e.result.activeMatchOrdinal ?? 0, total: e.result.matches ?? 0 } })
    })
    on('enter-html-full-screen', () => setUi({ htmlFullscreen: true }))
    on('leave-html-full-screen', () => setUi({ htmlFullscreen: false }))
    on<Electron.UpdateTargetUrlEvent>('update-target-url', (e) => {
      if (isActive()) setUi({ statusUrl: e.url })
    })
    on('focus', () => {
      const s = getState()
      if (s.split && (s.split.a === id || s.split.b === id) && s.activeId !== id) setState({ activeId: id })
      if (s.ui.menu || s.ui.downloads || s.ui.siteInfo || s.ui.shields || s.ui.workspaces) {
        setUi({ menu: false, downloads: false, siteInfo: false, shields: false, workspaces: false })
      }
    })

    hostRef.current.appendChild(el)
    return () => {
      offs.forEach((f) => f())
      unregisterWebview(id)
      el.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantWeb, partition])

  const internal = isInternal(tab.url)
  return (
    <div className={`tabview slot-${slot} ${focused ? 'focused' : ''}`} ref={hostRef}>
      {internal && (
        <div className="internal-layer">
          <InternalPage url={tab.url} tabId={tab.id} />
        </div>
      )}
      {!internal && tab.sleeping && (
        <div className="sleep-layer">
          <Icon name="sleep" size={40} />
          <p>This tab was sleeping to save memory</p>
        </div>
      )}
      {!internal && tab.reader && !tab.error && !tab.crashed && <ReaderLayer tab={tab} />}
      {!internal && tab.error && <ErrorPage tab={tab} />}
      {!internal && tab.crashed && (
        <div className="error-layer">
          <div className="error-box">
            <div className="error-emoji">😵</div>
            <h1>Oops! This page crashed</h1>
            <p>Something went wrong while displaying this page.</p>
            <button className="btn primary" onClick={() => reload(tab.id)}>Reload</button>
          </div>
        </div>
      )}
    </div>
  )
}

const errorText: Record<number, [string, string]> = {
  [-105]: ['This site can’t be reached', 'The server’s address could not be found. Check the spelling of the web address.'],
  [-106]: ['No internet', 'Check your network cables, modem and router, or reconnect to Wi‑Fi.'],
  [-102]: ['This site can’t be reached', 'The server refused to connect.'],
  [-118]: ['This site can’t be reached', 'The server took too long to respond.'],
  [-137]: ['This site can’t be reached', 'The server’s address could not be resolved.'],
  [-200]: ['Your connection is not private', 'Attackers might be trying to steal your information from this site. The certificate is not valid.'],
  [-201]: ['Your connection is not private', 'The certificate of this site has expired or is not yet valid.'],
  [-202]: ['Your connection is not private', 'The certificate of this site is not trusted.'],
  [-20]: ['Blocked', 'This request was blocked. In a Tor window this means Tor isn’t connected (the kill switch is on) or the .onion address is not valid.'],
  [-130]: ['Can’t reach Tor', 'The connection to Tor failed. Check the Tor Control Center.'],
  [-120]: ['This site can’t be reached over Tor', 'Tor couldn’t connect to this site. Onion services are sometimes offline; try again later.'],
  [-324]: ['This site can’t be reached', 'The server closed the connection without sending anything.']
}

function HttpsOnlyPage({ tab }: { tab: Tab }): React.JSX.Element {
  const http = tab.httpsFallback!
  const tor = useStore((s) => s.init.tor)
  const go = async (): Promise<void> => {
    await window.qou.invoke('https-only:allow', http)
    navigate(tab.id, http)
  }
  return (
    <div className="error-layer">
      <div className="error-box">
        <div className="error-emoji">🔓</div>
        <h1>Secure connection not available</h1>
        <p>
          <b>{hostOf(http)}</b> doesn’t offer a secure (https) connection. {tor
            ? 'Over plain http, the Tor exit relay and anyone after it can read and change what you send and receive on this site.'
            : 'Over plain http, others on your network can see and change what you send and receive on this site.'}
        </p>
        <code>{tab.error?.desc || 'HTTPS-only mode'}</code>
        <div className="row">
          <button className="btn primary" onClick={() => goBack(tab.id)}>Go back</button>
          <button className="btn" onClick={go}>Continue to http site</button>
        </div>
      </div>
    </div>
  )
}

function ErrorPage({ tab }: { tab: Tab }): React.JSX.Element {
  if (tab.httpsFallback) return <HttpsOnlyPage tab={tab} />
  const e = tab.error!
  const [title, desc] = errorText[e.code] ?? ['This page isn’t working', e.desc || 'An unexpected error occurred.']
  return (
    <div className="error-layer">
      <div className="error-box">
        <div className="error-emoji">{e.code === -106 ? '🦖' : e.code <= -200 && e.code > -300 ? '🔓' : '🌐'}</div>
        <h1>{title}</h1>
        <p>
          <b>{hostOf(e.url) || e.url}</b> — {desc}
        </p>
        <code>{e.desc || `ERR_${Math.abs(e.code)}`}</code>
        <div className="row">
          <button className="btn primary" onClick={() => reload(tab.id)}>Try again</button>
        </div>
      </div>
    </div>
  )
}
