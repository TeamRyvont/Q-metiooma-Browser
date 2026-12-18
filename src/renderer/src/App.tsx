import { useEffect, useState } from 'react'
import { useStore, getState, setState, setUi, newTab, updateTab, onStateChange, sleepInactiveTabs, closePopups, toast, activeTab, resetTorTabs, closeTab } from './store'
import { runCommand } from './commands'
import { TabStrip } from './components/TabStrip'
import { Toolbar, useOutsideClose } from './components/Toolbar'
import { WebArea } from './components/WebArea'
import { BookmarksBar, CommandPalette, FindBar, ToastView } from './components/Overlays'
import { WorkspaceSwitcher } from './components/Workspaces'
import type { DownloadInfo, Settings, Bookmark, SiteShields, Tab, TorStatus } from './types'

/** What a tab saves to the session file. */
// Ghost tabs are never written into the saved session.
const savable = (t: Tab): boolean => !t.ghost

function sessionTab(t: Tab): { url: string; title: string; pinned: boolean } {
  return { url: t.hasWeb && !t.url.startsWith('qou://') ? t.webUrl || t.url : t.url, title: t.title, pinned: t.pinned }
}

function useSystemDark(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = (): void => setDark(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return dark
}

export function App(): React.JSX.Element {
  const settings = useStore((s) => s.settings)
  const init = useStore((s) => s.init)
  const ui = useStore((s) => s.ui)
  const systemDark = useSystemDark()
  const dark = init.incognito || settings.theme === 'dark' || (settings.theme === 'system' && systemDark)
  const vertical = settings.verticalTabs

  useOutsideClose()

  // Theme / appearance on the root element.
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = dark ? 'dark' : 'light'
    // iOS style: the accent stays vivid on AMOLED black instead of turning pastel.
    root.style.setProperty('--accent', init.tor ? '#c39bff' : init.incognito ? '#8ab4f8' : dark ? `color-mix(in srgb, ${settings.accent} 85%, #fff)` : settings.accent)
    root.classList.toggle('no-anim', !settings.animations)
    root.classList.toggle('compact', settings.compactMode)
  }, [dark, settings.accent, settings.animations, settings.compactMode, init.incognito, init.tor])

  // Messages from the main process.
  useEffect(() => {
    const pendingBlocked = new Map<number, number>()
    let raf = 0
    const flushBlocked = (): void => {
      raf = 0
      const map = new Map(pendingBlocked)
      pendingBlocked.clear()
      setState((s) => ({ tabs: s.tabs.map((t) => (t.wcId && map.has(t.wcId) ? { ...t, blocked: map.get(t.wcId)! } : t)) }))
    }
    const offs = [
      window.qou.on('shortcut', (cmd: string) => runCommand(cmd)),
      window.qou.on('open-tab', ({ url, background, ghost }: { url: string; background: boolean; ghost?: boolean }) => newTab(url, { background, ghost, openerId: getState().activeId })),
      // Panic Mode: ghost tabs close here; main wipes their partitions.
      window.qou.on('panic:ghost', () => {
        const s = getState()
        const ghosts = s.tabs.filter((t) => t.ghost && !t.closing)
        const parked = Object.values(s.parked).some((p) => p.tabs.some((t) => t.ghost))
        if (parked) {
          const next: typeof s.parked = {}
          for (const [k, p] of Object.entries(s.parked)) next[k] = { ...p, tabs: p.tabs.filter((t) => !t.ghost) }
          setState({ parked: next })
        }
        ghosts.forEach((t) => closeTab(t.id, false))
      }),
      window.qou.on('panic:muted', () => setState((s) => ({ tabs: s.tabs.map((t) => (t.hasWeb ? { ...t, muted: true } : t)) }))),
      window.qou.on('panic:done', (done: string[]) => toast(done.length ? `Panic Mode: ${done.join(', ')}` : 'Panic Mode: nothing to do')),
      window.qou.on('downloads:update', (list: DownloadInfo[]) => setState({ downloads: [...list] })),
      window.qou.on('downloads:started', () => setUi({ downloads: true, menu: false })),
      window.qou.on('adblock:blocked', ({ webContentsId, count }: { webContentsId: number; count: number }) => {
        pendingBlocked.set(webContentsId, count)
        if (!raf) raf = requestAnimationFrame(flushBlocked)
      }),
      window.qou.on('settings:changed', (s: Settings) => setState({ settings: s })),
      window.qou.on('bookmarks:changed', (b: Bookmark[]) => setState({ bookmarks: b })),
      window.qou.on('window:fullscreen', (v: boolean) => setUi({ fullscreen: v })),
      window.qou.on('window:maximized', (v: boolean) => setUi({ maximized: v })),
      window.qou.on('window:focus', (v: boolean) => setUi({ windowFocused: v })),
      window.qou.on('shields:changed', (sh: Record<string, SiteShields>) => setState({ shields: sh })),
      window.qou.on('shields:popup-blocked', ({ webContentsId, url }: { webContentsId: number; url: string }) => {
        const t = activeTab()
        if (t?.wcId !== webContentsId) return
        toast('Pop-up blocked on this site', 'Open in tab', () => newTab(url, { openerId: t.id }))
      }),
      window.qou.on('tor:status', (tor: TorStatus) => setState((s) => ({ tor, torSeenReady: s.torSeenReady || tor.state === 'ready' }))),
      window.qou.on('tor:new-identity', () => {
        if (getState().init.tor) resetTorTabs()
      }),
      window.qou.on('https-only:failed', ({ webContentsId, url, code }: { webContentsId: number; url: string; code: number }) => {
        const t = getState().tabs.find((x) => x.wcId === webContentsId)
        if (!t) return
        updateTab(t.id, { httpsFallback: url, loading: false, error: t.error ?? { code, desc: 'HTTPS_NOT_AVAILABLE', url } })
      }),
      window.qou.on('tor:onion-blocked', ({ url }: { url: string }) => {
        toast('Onion sites open only in a Tor window', 'Open in Tor window', () => window.qou.invoke('window:new', { tor: true, url }))
      })
    ]
    return () => offs.forEach((f) => f())
  }, [])

  // Save the session (debounced) so tabs come back after a restart.
  useEffect(() => {
    if (init.incognito) return
    let timer: ReturnType<typeof setTimeout> | null = null
    let lastJson = ''
    const save = (): void => {
      const s = getState()
      const tabs = s.tabs.filter((t) => !t.closing)
      const data = {
        tabs: tabs.filter(savable).map(sessionTab),
        active: Math.max(0, tabs.filter(savable).findIndex((t) => t.id === s.activeId)),
        current: s.wsId,
        workspaces: s.workspaces.map((w) => {
          const p = w.id === s.wsId ? undefined : s.parked[w.id]
          const pt = p?.tabs ?? []
          const keep = pt.filter(savable)
          return { ...w, tabs: keep.map(sessionTab), active: Math.max(0, keep.findIndex((t) => t.id === p?.activeId)) }
        })
      }
      const json = JSON.stringify(data)
      if (json !== lastJson) {
        lastJson = json
        window.qou.invoke('session:save', data)
      }
    }
    const off = onStateChange(() => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(save, 800)
    })
    save()
    return () => {
      off()
      if (timer) clearTimeout(timer)
    }
  }, [init.incognito])

  // Memory saver.
  useEffect(() => {
    const t = setInterval(sleepInactiveTabs, 60_000)
    return () => clearInterval(t)
  }, [])

  // Escape closes popups.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      const s = getState()
      const ui = s.ui
      const anyOpen = ui.find || ui.menu || ui.downloads || ui.palette || ui.siteInfo || ui.shields || ui.workspaces
      if (ui.find) setUi({ find: false })
      closePopups()
      const t = activeTab()
      if (!anyOpen && t?.reader) updateTab(t.id, { reader: undefined })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Keep the window title in sync with the active tab.
  const title = useStore((s) => s.tabs.find((t) => t.id === s.activeId)?.title)
  useEffect(() => {
    document.title = `${title || 'Q-metiooma Browser'} - Q-metiooma Browser${init.tor ? ' (Tor)' : init.incognito ? ' (Incognito)' : ''}`
  }, [title, init.incognito, init.tor])

  const cls = [
    'app',
    `platform-${init.platform}`,
    init.incognito && 'incognito',
    init.tor && 'tor-window',
    vertical && 'vertical-tabs',
    ui.htmlFullscreen && 'html-fs',
    ui.fullscreen && 'win-fs',
    !ui.windowFocused && 'blurred'
  ].filter(Boolean).join(' ')

  return (
    <div className={cls}>
      {!vertical && (
        <div className="titlebar">
          <WorkspaceSwitcher />
          <TabStrip />
          <div className="caption-space" />
        </div>
      )}
      <Toolbar asTitlebar={vertical} />
      <BookmarksBar />
      <div className="main-row">
        {vertical && (
          <aside className="vtabs">
            <WorkspaceSwitcher vertical />
            <TabStrip vertical />
          </aside>
        )}
        <div className="content">
          <WebArea />
          <FindBar />
        </div>
      </div>
      <CommandPalette />
      <ToastView />
    </div>
  )
}

function lighten(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const n = parseInt(m[1], 16)
  const mix = (c: number): number => Math.round(c + (255 - c) * 0.35)
  const r = mix(n >> 16), g = mix((n >> 8) & 255), b = mix(n & 255)
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`
}

export { updateTab }
