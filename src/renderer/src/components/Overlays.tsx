import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore, getState, setUi, getWebview, zoom, activate, navigate, newTab, updateSettings, switchWorkspace } from '../store'
import { runCommand, paletteCommands, openInternal } from '../commands'
import { Icon, IconName } from '../icons'
import { faviconFallback, formatBytes, isInternal, hostOf } from '../url'
import type { Bookmark, DownloadInfo, HistoryEntry } from '../types'

// ---------------------------------------------------------------------------
// ⋮ App menu
// ---------------------------------------------------------------------------
export function AppMenu(): React.JSX.Element | null {
  const open = useStore((s) => s.ui.menu)
  const tab = useStore((s) => s.tabs.find((t) => t.id === s.activeId))
  const settings = useStore((s) => s.settings)
  if (!open) return null
  const mod = navigator.platform.toLowerCase().includes('mac') ? '⌘' : 'Ctrl+'
  const run = (cmd: string) => () => {
    setUi({ menu: false })
    runCommand(cmd)
  }
  const pct = Math.round(Math.pow(1.2, tab?.zoom ?? 0) * 100)
  const Item = ({ icon, label, cmd, sc }: { icon: IconName; label: string; cmd: string; sc?: string }): React.JSX.Element => (
    <button className="menu-item" onClick={run(cmd)}>
      <Icon name={icon} size={18} />
      <span>{label}</span>
      {sc && <kbd>{sc}</kbd>}
    </button>
  )
  return (
    <div className="popover app-menu">
      <Item icon="add" label="New tab" cmd="new-tab" sc={`${mod}T`} />
      <Item icon="window" label="New window" cmd="new-window" sc={`${mod}N`} />
      <Item icon="incognito" label="New Incognito window" cmd="new-incognito" sc={`${mod}Shift+N`} />
      <Item icon="onion" label="New Tor window" cmd="new-tor-window" sc="Alt+Shift+N" />
      <Item icon="ghost" label="New ghost tab" cmd="new-ghost-tab" sc="Alt+Shift+G" />
      <Item icon="shield" label="Q-Guard" cmd="guard" />
      <Item icon="warning" label="Panic Mode" cmd="panic" sc="Ctrl+Alt+Shift+P" />
      <div className="menu-sep" />
      <div className="menu-zoom">
        <Icon name="search" size={18} />
        <span>Zoom</span>
        <div className="zoom-ctrl">
          <button onClick={() => tab && zoom(tab.id, -1)}><Icon name="remove" size={16} /></button>
          <span>{pct}%</span>
          <button onClick={() => tab && zoom(tab.id, 1)}><Icon name="add" size={16} /></button>
          <button title="Full screen" onClick={run('fullscreen')}><Icon name="fullscreen" size={16} /></button>
        </div>
      </div>
      <div className="menu-sep" />
      <Item icon="history" label="History" cmd="history" sc={`${mod}H`} />
      <Item icon="download" label="Downloads" cmd="downloads" sc={`${mod}J`} />
      <Item icon="bookmark" label="Bookmarks" cmd="bookmarks" sc={`${mod}Shift+O`} />
      <div className="menu-sep" />
      <Item icon="split" label="Split view" cmd="split-view" sc={`${mod}\\`} />
      <Item icon="reader" label="Reader mode" cmd="reader" sc="F9" />
      <Item icon="bolt" label="Command palette" cmd="palette" sc={`${mod}K`} />
      <Item icon="search" label="Find…" cmd="find" sc={`${mod}F`} />
      <Item icon="camera" label="Screenshot" cmd="screenshot" sc={`${mod}Shift+S`} />
      <Item icon="pdf" label="Save as PDF" cmd="pdf" />
      <Item icon="print" label="Print…" cmd="print" sc={`${mod}P`} />
      <Item icon="sleep" label="Sleep background tabs" cmd="sleep-tabs" />
      <div className="menu-sep" />
      <div className="menu-toggles">
        <button className={settings.verticalTabs ? 'on' : ''} onClick={() => updateSettings({ verticalTabs: !settings.verticalTabs })}>
          <Icon name="sidebar" size={18} />
          <span>Vertical tabs</span>
        </button>
        <button className={document.documentElement.dataset.theme === 'dark' ? 'on' : ''} onClick={run('toggle-theme')}>
          <Icon name="moon" size={18} />
          <span>Dark mode</span>
        </button>
        <button className={settings.adblock ? 'on' : ''} onClick={() => updateSettings({ adblock: !settings.adblock })}>
          <Icon name="shield" size={18} />
          <span>Ad blocker</span>
        </button>
      </div>
      <div className="menu-sep" />
      <Item icon="code" label="Developer tools" cmd="devtools" sc="F12" />
      <Item icon="trash" label="Clear browsing data" cmd="clear-data" sc={`${mod}Shift+Del`} />
      <Item icon="import" label="Import bookmarks and history" cmd="import-data" />
      <Item icon="settings" label="Settings" cmd="settings" sc={`${mod},`} />
      <div className="menu-sep" />
      <Item icon="exit" label="Exit" cmd="quit" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Downloads bubble
// ---------------------------------------------------------------------------
export function DownloadRow({ d, compact = false }: { d: DownloadInfo; compact?: boolean }): React.JSX.Element {
  const act = (a: string) => (e: React.MouseEvent): void => {
    e.stopPropagation()
    window.qou.invoke('downloads:action', d.id, a)
  }
  const pct = d.total ? d.received / d.total : 0
  const eta = d.speed > 0 && d.total ? Math.round((d.total - d.received) / d.speed) : 0
  const status =
    d.state === 'progressing'
      ? d.paused
        ? `Paused — ${formatBytes(d.received)} of ${formatBytes(d.total)}`
        : `${formatBytes(d.speed)}/s — ${formatBytes(d.received)} of ${d.total ? formatBytes(d.total) : '?'}${eta ? `, ${eta < 60 ? eta + ' s' : Math.round(eta / 60) + ' min'} left` : ''}`
      : d.state === 'completed'
        ? `${formatBytes(d.total || d.received)} • Done`
        : d.state === 'cancelled'
          ? 'Cancelled'
          : 'Failed — network error'
  const ext = d.filename.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE'
  return (
    <div className={`dl-row ${d.state} ${compact ? 'compact' : ''}`} onClick={d.state === 'completed' ? act('open') : undefined}>
      <div className="dl-file">{ext}</div>
      <div className="dl-info">
        <div className="dl-name" title={d.filename}>{d.filename}</div>
        <div className="dl-status">{status}</div>
        {d.state === 'progressing' && (
          <div className="dl-progress">
            <div style={{ transform: `scaleX(${pct})` }} className={d.total ? '' : 'indeterminate'} />
          </div>
        )}
        {!compact && <div className="dl-url">{d.url.slice(0, 120)}</div>}
      </div>
      <div className="dl-actions">
        {d.state === 'progressing' && (
          <>
            <button title={d.paused ? 'Resume' : 'Pause'} onClick={act(d.paused ? 'resume' : 'pause')}><Icon name={d.paused ? 'play' : 'pause'} size={16} /></button>
            <button title="Cancel" onClick={act('cancel')}><Icon name="close" size={16} /></button>
          </>
        )}
        {d.state === 'completed' && (
          <button title="Show in folder" onClick={act('show')}><Icon name="folder" size={16} /></button>
        )}
        {d.state !== 'progressing' && (
          <button title="Remove from list" onClick={act('remove')}><Icon name="trash" size={16} /></button>
        )}
      </div>
    </div>
  )
}

export function DownloadsBubble(): React.JSX.Element | null {
  const open = useStore((s) => s.ui.downloads)
  const downloads = useStore((s) => s.downloads)
  if (!open) return null
  return (
    <div className="popover downloads-bubble">
      <div className="pop-title">
        <span>Recent downloads</span>
        <button className="link" onClick={() => { setUi({ downloads: false }); openInternal('qou://downloads') }}>
          See all <Icon name="openNew" size={14} />
        </button>
      </div>
      {downloads.length === 0 && <div className="empty">No downloads yet</div>}
      <div className="dl-list">
        {downloads.slice(0, 6).map((d) => <DownloadRow key={d.id} d={d} compact />)}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Find in page
// ---------------------------------------------------------------------------
export function FindBar(): React.JSX.Element | null {
  const open = useStore((s) => s.ui.find)
  const text = useStore((s) => s.ui.findText)
  const result = useStore((s) => s.ui.findResult)
  const activeId = useStore((s) => s.activeId)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.select(), 0)
    else getWebview(getState().activeId)?.stopFindInPage('clearSelection')
  }, [open])

  useEffect(() => {
    return () => getWebview(activeId)?.stopFindInPage('clearSelection')
  }, [activeId])

  if (!open) return null
  const wv = (): ReturnType<typeof getWebview> => getWebview(getState().activeId)
  const search = (t: string): void => {
    setUi({ findText: t })
    const w = wv()
    if (!w) return
    if (!t) {
      w.stopFindInPage('clearSelection')
      setUi({ findResult: { active: 0, total: 0 } })
    } else w.findInPage(t, { findNext: true })
  }
  const step = (forward: boolean): void => {
    if (text) wv()?.findInPage(text, { forward, findNext: false })
  }
  const close = (): void => setUi({ find: false, findResult: { active: 0, total: 0 } })
  return (
    <div className="findbar popover">
      <input
        ref={inputRef}
        value={text}
        placeholder="Find in page"
        onChange={(e) => search(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') step(!e.shiftKey)
          if (e.key === 'Escape') close()
        }}
      />
      <span className={`find-count ${text && result.total === 0 ? 'none' : ''}`}>
        {text ? `${result.active}/${result.total}` : ''}
      </span>
      <div className="find-sep" />
      <button onClick={() => step(false)} title="Previous"><Icon name="up" size={18} /></button>
      <button onClick={() => step(true)} title="Next"><Icon name="down" size={18} /></button>
      <button onClick={close} title="Close"><Icon name="close" size={18} /></button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Command palette (Ctrl+K): commands, tabs, bookmarks, history
// ---------------------------------------------------------------------------
interface PItem {
  key: string
  group: string
  label: string
  sub?: string
  icon?: IconName
  img?: string
  shortcut?: string
  run: () => void
}

function score(text: string, q: string): number {
  const t = text.toLowerCase()
  if (!q) return 1
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  let s = 0
  for (const w of words) {
    const i = t.indexOf(w)
    if (i < 0) return 0
    s += i === 0 ? 3 : t[i - 1] === ' ' ? 2 : 1
  }
  return s
}

export function CommandPalette(): React.JSX.Element | null {
  const open = useStore((s) => s.ui.palette)
  const tabs = useStore((s) => s.tabs)
  const bookmarks = useStore((s) => s.bookmarks)
  const incognito = useStore((s) => s.init.incognito)
  const workspaces = useStore((s) => s.workspaces)
  const wsId = useStore((s) => s.wsId)
  const parked = useStore((s) => s.parked)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) {
      setQ('')
      setSel(0)
      setTimeout(() => inputRef.current?.focus(), 10)
    }
  }, [open])

  useEffect(() => {
    if (!open || incognito) return
    let alive = true
    window.qou.invoke('history:list', q, 8).then((h: HistoryEntry[]) => alive && setHistory(h))
    return () => {
      alive = false
    }
  }, [q, open, incognito])

  const items = useMemo<PItem[]>(() => {
    const close = (): void => setUi({ palette: false })
    const out: (PItem & { s: number })[] = []
    for (const t of tabs) {
      if (t.closing) continue
      const s = score(`${t.title} ${t.url}`, q)
      if (s) out.push({ key: 't' + t.id, group: 'Open tabs', label: t.title || t.url, sub: isInternal(t.url) ? t.url : hostOf(t.url), img: t.favicon || faviconFallback(t.url), icon: 'tabs', run: () => { close(); activate(t.id) }, s: s + 2 })
    }
    if (!incognito && workspaces.length > 1) {
      for (const w of workspaces) {
        if (w.id === wsId) continue
        const s = score(`workspace ${w.name}`, q)
        if (s) out.push({ key: 'w' + w.id, group: 'Workspaces', label: `Switch to “${w.name}”`, icon: 'layers', run: () => { close(); switchWorkspace(w.id) }, s: s + 1 })
      }
    }
    if (q) {
      // Tabs parked in other workspaces: picking one switches there.
      for (const w of workspaces) {
        for (const t of parked[w.id]?.tabs ?? []) {
          const s = score(`${t.title} ${t.url}`, q)
          if (s) out.push({ key: 'pt' + t.id, group: 'Open tabs', label: t.title || t.url, sub: `${w.name} · ${hostOf(t.url)}`, img: t.favicon || faviconFallback(t.url), icon: 'tabs', run: () => { close(); switchWorkspace(w.id); activate(t.id) }, s: s + 1 })
        }
      }
    }
    for (const c of paletteCommands) {
      const s = score(c.label, q)
      if (s) out.push({ key: 'c' + c.id, group: 'Commands', label: c.label, icon: c.icon, shortcut: c.shortcut, run: () => { close(); runCommand(c.id) }, s: s + 1 })
    }
    if (q) {
      for (const b of bookmarks as Bookmark[]) {
        const s = score(`${b.title} ${b.url}`, q)
        if (s) out.push({ key: 'b' + b.id, group: 'Bookmarks', label: b.title, sub: hostOf(b.url), img: b.favicon || faviconFallback(b.url), icon: 'star', run: () => { close(); newTab(b.url) }, s })
      }
      for (const h of history.slice(0, 6)) {
        out.push({ key: 'h' + h.url, group: 'History', label: h.title || h.url, sub: hostOf(h.url), img: h.favicon || faviconFallback(h.url), icon: 'history', run: () => { close(); newTab(h.url) }, s: 0.5 })
      }
      out.push({ key: 'search', group: 'Search', label: `Search the web for “${q}”`, icon: 'search', run: () => { close(); navigate(getState().activeId, q) }, s: 0.1 })
    }
    const order = ['Open tabs', 'Workspaces', 'Commands', 'Bookmarks', 'History', 'Search']
    return out
      .sort((a, b) => (q ? b.s - a.s : order.indexOf(a.group) - order.indexOf(b.group)))
      .slice(0, 40)
  }, [tabs, bookmarks, history, q, workspaces, wsId, parked, incognito])

  useEffect(() => {
    listRef.current?.querySelector('.p-item.sel')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  if (!open) return null
  return (
    <div className="palette-backdrop" onMouseDown={() => setUi({ palette: false })}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <div className="p-input">
          <Icon name="bolt" size={20} />
          <input
            ref={inputRef}
            value={q}
            placeholder="Search tabs, commands, bookmarks, history…"
            onChange={(e) => { setQ(e.target.value); setSel(0) }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)) }
              if (e.key === 'Enter') items[sel]?.run()
              if (e.key === 'Escape') setUi({ palette: false })
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="p-list" ref={listRef}>
          {items.map((it, i) => (
            <div key={it.key}>
              {(i === 0 || items[i - 1].group !== it.group) && !q && <div className="p-group">{it.group}</div>}
              <div className={`p-item ${i === sel ? 'sel' : ''}`} onMouseEnter={() => setSel(i)} onClick={it.run}>
                <span className="p-icon">
                  {it.img ? <img src={it.img} onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} /> : it.icon && <Icon name={it.icon} size={18} />}
                </span>
                <span className="p-label">{it.label}</span>
                {it.sub && <span className="p-sub">{it.sub}</span>}
                {q && <span className="p-tag">{it.group}</span>}
                {it.shortcut && <kbd>{it.shortcut}</kbd>}
              </div>
            </div>
          ))}
          {items.length === 0 && <div className="empty">No results</div>}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------
export function ToastView(): React.JSX.Element {
  const toast = useStore((s) => s.ui.toast)
  const [last, setLast] = useState(toast)
  useEffect(() => {
    if (toast) setLast(toast)
  }, [toast])
  return (
    <div className={`toast ${toast ? 'show' : ''}`} key={last?.id}>
      <span>{last?.text}</span>
      {last?.actionLabel && (
        <button onClick={() => { last.action?.(); setUi({ toast: null }) }}>{last.actionLabel}</button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Bookmarks bar
// ---------------------------------------------------------------------------
export function BookmarksBar(): React.JSX.Element | null {
  const show = useStore((s) => s.settings.showBookmarksBar)
  const bookmarks = useStore((s) => s.bookmarks)
  const activeUrl = useStore((s) => s.tabs.find((t) => t.id === s.activeId)?.url)
  const [dragId, setDragId] = useState<string | null>(null)
  // No bookmarks yet: no bar at all, rather than a strip of hint text.
  if (!show || bookmarks.length === 0) return null

  const onContext = async (e: React.MouseEvent, b: Bookmark): Promise<void> => {
    e.preventDefault()
    const choice = await window.qou.invoke('app:show-menu', [
      { id: 'open', label: 'Open' },
      { id: 'newtab', label: 'Open in new tab' },
      { id: 'window', label: 'Open in new window' },
      { id: 'incognito', label: 'Open in incognito window' },
      { id: 'sep', type: 'separator' },
      { id: 'rename', label: 'Rename…' },
      { id: 'copy', label: 'Copy link' },
      { id: 'delete', label: 'Delete' }
    ], e.clientX, e.clientY)
    const list = getState().bookmarks
    if (choice === 'open') navigate(getState().activeId, b.url)
    if (choice === 'newtab') newTab(b.url, { background: true })
    if (choice === 'window') window.qou.invoke('window:new', { url: b.url })
    if (choice === 'incognito') window.qou.invoke('window:new', { url: b.url, incognito: true })
    if (choice === 'copy') navigator.clipboard.writeText(b.url)
    if (choice === 'delete') window.qou.invoke('bookmarks:update', list.filter((x) => x.id !== b.id))
    if (choice === 'rename') openInternal('qou://bookmarks')
  }

  const onDrop = (target: Bookmark): void => {
    if (!dragId || dragId === target.id) return
    const list = [...getState().bookmarks]
    const from = list.findIndex((x) => x.id === dragId)
    const [item] = list.splice(from, 1)
    list.splice(list.findIndex((x) => x.id === target.id), 0, item)
    window.qou.invoke('bookmarks:update', list)
    setDragId(null)
  }

  return (
    <div className="bookmarks-bar">
      {bookmarks.map((b) => (
        <button
          key={b.id}
          className={`bm-item ${activeUrl === b.url ? 'current' : ''}`}
          title={`${b.title}\n${b.url}`}
          draggable
          onDragStart={() => setDragId(b.id)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => onDrop(b)}
          onClick={(e) => (e.ctrlKey || e.metaKey ? newTab(b.url, { background: true }) : navigate(getState().activeId, b.url))}
          onAuxClick={(e) => e.button === 1 && newTab(b.url, { background: true })}
          onContextMenu={(e) => onContext(e, b)}
        >
          <img src={b.favicon || faviconFallback(b.url)} onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} />
          <span>{b.title}</span>
        </button>
      ))}
      <div className="bm-spacer" />
      <button className="bm-item all" onClick={() => openInternal('qou://bookmarks')}>
        <Icon name="folder" size={16} />
        <span>All bookmarks</span>
      </button>
    </div>
  )
}
