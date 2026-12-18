import { runCommand } from '../commands'
import { useEffect, useRef, useState, memo } from 'react'
import {
  useStore, getState, activate, closeTab, newTab, moveTab, togglePin, toggleMute, duplicateTab, reload,
  splitWith, setGroup, reopenClosed, closeTabs, getTab, moveTabToWorkspace, createWorkspace
} from '../store'
import { Icon, QouLogo } from '../icons'
import { faviconFallback, hostOf, isInternal } from '../url'
import type { Tab } from '../types'

export const GROUP_COLORS: Record<string, string> = {
  Blue: '#1a73e8', Red: '#d93025', Yellow: '#f9ab00', Green: '#1e8e3e', Pink: '#d01884', Purple: '#9334e6', Cyan: '#007b83', Orange: '#fa903e'
}

interface DragState {
  id: string
  from: number
  to: number
  delta: number
  size: number
  active: boolean
}

export function TabStrip({ vertical = false }: { vertical?: boolean }): React.JSX.Element {
  const tabs = useStore((s) => s.tabs)
  const activeId = useStore((s) => s.activeId)
  const split = useStore((s) => s.split)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [settling, setSettling] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null)
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const onPointerDown = (e: React.PointerEvent, t: Tab, index: number): void => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('.tab-btn')) return
    activate(t.id)
    setHover(null)
    const list = listRef.current
    if (!list) return
    const els = [...list.querySelectorAll<HTMLElement>('.tab:not(.closing)')]
    const rects = els.map((el) => el.getBoundingClientRect())
    const visible = getState().tabs.filter((x) => !x.closing)
    const from = visible.findIndex((x) => x.id === t.id)
    if (from < 0 || !rects[from]) return
    const pos = (ev: { clientX: number; clientY: number }): number => (vertical ? ev.clientY : ev.clientX)
    const start = pos(e)
    const r = rects[from]
    const size = vertical ? r.height + 2 : r.width
    const center = (rc: DOMRect): number => (vertical ? rc.top + rc.height / 2 : rc.left + rc.width / 2)
    const pinned = visible[from].pinned
    let current: DragState = { id: t.id, from, to: from, delta: 0, size, active: false }
    void index

    const move = (ev: PointerEvent): void => {
      const delta = pos(ev) - start
      if (!current.active && Math.abs(delta) < 6) return
      const c = center(r) + delta
      let to = from
      for (let i = from + 1; i < rects.length; i++) if (visible[i].pinned === pinned && c > center(rects[i])) to = i
      for (let i = from - 1; i >= 0; i--) if (visible[i].pinned === pinned && c < center(rects[i])) to = i
      current = { ...current, delta, to, active: true }
      setDrag(current)
    }
    const up = (ev: PointerEvent): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (!current.active) return
      const stripRect = list.getBoundingClientRect()
      const off = vertical ? ev.clientX > stripRect.right + 80 : ev.clientY > stripRect.bottom + 80
      setSettling(true)
      setDrag(null)
      if (off && visible.length > 1) {
        // Tear the tab out into its own window.
        const tab = getTab(current.id)
        if (tab) {
          window.qou.invoke('window:new', { url: tab.webUrl || tab.url })
          closeTab(tab.id)
        }
      } else if (current.to !== current.from) {
        const all = getState().tabs
        const targetId = visible[current.to].id
        moveTab(current.id, all.findIndex((x) => x.id === targetId))
      }
      requestAnimationFrame(() => requestAnimationFrame(() => setSettling(false)))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const shiftFor = (i: number, id: string): number => {
    if (!drag) return 0
    if (id === drag.id) return drag.delta
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -drag.size
    if (drag.to < drag.from && i >= drag.to && i < drag.from) return drag.size
    return 0
  }

  const onContextMenu = async (e: React.MouseEvent, t: Tab): Promise<void> => {
    e.preventDefault()
    const s = getState()
    const visible = s.tabs.filter((x) => !x.closing)
    const idx = visible.findIndex((x) => x.id === t.id)
    const groupItems = Object.keys(GROUP_COLORS).map((c) => ({ id: `group:${c}`, label: `Group: ${c}`, checked: t.group === GROUP_COLORS[c] }))
    const wsItems = s.init.incognito
      ? []
      : [
          ...s.workspaces.filter((w) => w.id !== s.wsId).map((w) => ({ id: `ws:${w.id}`, label: `Move to workspace “${w.name}”` })),
          { id: 'ws-new', label: 'Move to new workspace' },
          { id: 'sep', type: 'separator' as const }
        ]
    const choice: string | null = await window.qou.invoke('app:show-menu', [
      { id: 'new-right', label: 'New tab to the right' },
      { id: 'sep', type: 'separator' },
      { id: 'reload', label: 'Reload' },
      { id: 'duplicate', label: 'Duplicate' },
      { id: 'ghost', label: 'Reopen as ghost tab', enabled: !t.ghost && !s.init.tor && t.hasWeb },
      { id: 'pin', label: t.pinned ? 'Unpin' : 'Pin', enabled: !t.ghost },
      { id: 'mute', label: t.muted ? 'Unmute site' : 'Mute site' },
      { id: 'split', label: 'Open in split view', enabled: t.id !== s.activeId },
      { id: 'sep', type: 'separator' },
      ...groupItems,
      { id: 'ungroup', label: 'Remove from group', enabled: !!t.group },
      { id: 'sep', type: 'separator' },
      ...wsItems,
      { id: 'close', label: 'Close' },
      { id: 'close-others', label: 'Close other tabs', enabled: visible.length > 1 },
      { id: 'close-right', label: 'Close tabs to the right', enabled: idx < visible.length - 1 },
      { id: 'close-duplicates', label: 'Close duplicate tabs' },
      { id: 'sep', type: 'separator' },
      { id: 'reopen', label: 'Reopen closed tab', enabled: s.closed.length > 0 }
    ], e.clientX, e.clientY)
    if (!choice) return
    if (choice.startsWith('group:')) return setGroup(t.id, GROUP_COLORS[choice.slice(6)])
    if (choice.startsWith('ws:')) return moveTabToWorkspace(t.id, choice.slice(3))
    if (choice === 'ws-new') return moveTabToWorkspace(t.id, createWorkspace(undefined, false))
    switch (choice) {
      case 'new-right': newTab(undefined, { index: s.tabs.findIndex((x) => x.id === t.id) + 1 }); break
      case 'reload': reload(t.id); break
      case 'duplicate': duplicateTab(t.id); break
      case 'ghost': newTab(t.webUrl || t.url, { index: s.tabs.findIndex((x) => x.id === t.id) + 1, ghost: true }); break
      case 'pin': togglePin(t.id); break
      case 'mute': toggleMute(t.id); break
      case 'split': splitWith(t.id); break
      case 'ungroup': setGroup(t.id, undefined); break
      case 'close': closeTab(t.id); break
      case 'close-others': closeTabs(visible.filter((x) => x.id !== t.id && !x.pinned).map((x) => x.id)); break
      case 'close-right': closeTabs(visible.slice(idx + 1).filter((x) => !x.pinned).map((x) => x.id)); break
      case 'close-duplicates': runCommand('close-duplicates'); break
      case 'reopen': reopenClosed(); break
    }
  }

  const onEnter = (e: React.MouseEvent, t: Tab): void => {
    if (drag) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    if (hoverTimer.current) clearTimeout(hoverTimer.current)
    const show = (): void => setHover({ id: t.id, x: vertical ? rect.right + 8 : rect.left, y: vertical ? rect.top : rect.bottom + 4 })
    if (hover) show()
    else hoverTimer.current = setTimeout(show, 600)
  }
  const onLeave = (): void => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current)
    hoverTimer.current = setTimeout(() => setHover(null), 80)
  }

  // Scroll the active tab into view in vertical mode.
  useEffect(() => {
    if (!vertical) return
    listRef.current?.querySelector('.tab.active')?.scrollIntoView({ block: 'nearest' })
  }, [activeId, vertical])

  let visibleIndex = -1
  const hoverTab = hover ? tabs.find((t) => t.id === hover.id) : undefined

  return (
    <div className={`tab-list ${vertical ? 'vertical' : ''} ${drag ? 'dragging' : ''} ${settling ? 'settling' : ''}`} ref={listRef}
      onWheel={(e) => {
        if (vertical) return
        const visible = getState().tabs.filter((x) => !x.closing)
        const i = visible.findIndex((x) => x.id === getState().activeId)
        const next = visible[i + (e.deltaY > 0 ? 1 : -1)]
        if (next) activate(next.id)
      }}>
      {tabs.map((t) => {
        if (!t.closing) visibleIndex++
        const i = visibleIndex
        const inSplit = !!split && (split.a === t.id || split.b === t.id)
        return (
          <TabItem
            key={t.id}
            tab={t}
            active={t.id === activeId}
            inSplit={inSplit}
            shift={t.closing ? 0 : shiftFor(i, t.id)}
            dragging={drag?.id === t.id}
            vertical={vertical}
            onPointerDown={(e) => onPointerDown(e, t, i)}
            onContextMenu={(e) => onContextMenu(e, t)}
            onEnter={(e) => onEnter(e, t)}
            onLeave={onLeave}
          />
        )
      })}
      <button className="new-tab-btn" title="New tab" onClick={() => newTab()}>
        <Icon name="add" size={vertical ? 18 : 20} />
        {vertical && <span>New tab</span>}
      </button>
      {hoverTab && hover && !drag && (
        <div className="hover-card" style={{ left: hover.x, top: hover.y }}>
          <div className="hc-title">{hoverTab.title}</div>
          <div className="hc-host">
            {isInternal(hoverTab.url) ? 'Q-metiooma Browser' : hostOf(hoverTab.url)}
            {hoverTab.sleeping && <span className="hc-badge">💤 Sleeping</span>}
            {hoverTab.blocked > 0 && <span className="hc-badge">🛡 {hoverTab.blocked} blocked</span>}
          </div>
        </div>
      )}
    </div>
  )
}

interface TabItemProps {
  tab: Tab
  active: boolean
  inSplit: boolean
  shift: number
  dragging: boolean
  vertical: boolean
  onPointerDown: (e: React.PointerEvent) => void
  onContextMenu: (e: React.MouseEvent) => void
  onEnter: (e: React.MouseEvent) => void
  onLeave: () => void
}

const TabItem = memo(function TabItem({ tab: t, active, inSplit, shift, dragging, vertical, onPointerDown, onContextMenu, onEnter, onLeave }: TabItemProps) {
  const [favError, setFavError] = useState(false)
  useEffect(() => setFavError(false), [t.favicon])
  const icon = t.favicon && !favError ? t.favicon : !isInternal(t.url) && !favError ? faviconFallback(t.url) : ''
  const cls = [
    'tab',
    active && 'active',
    t.pinned && 'pinned',
    t.closing && 'closing',
    inSplit && 'in-split',
    dragging && 'drag-src',
    t.sleeping && 'sleeping',
    t.group && 'grouped',
    t.ghost && 'ghost'
  ].filter(Boolean).join(' ')

  return (
    <div
      className={cls}
      data-id={t.id}
      style={{
        transform: shift ? (vertical ? `translateY(${shift}px)` : `translateX(${shift}px)`) : undefined,
        ['--group' as string]: t.group
      }}
      onPointerDown={onPointerDown}
      onAuxClick={(e) => e.button === 1 && closeTab(t.id)}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      onContextMenu={onContextMenu}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <div className="tab-shape" />
      <div className="tab-content">
        <div className="tab-icon">
          {t.loading ? (
            <div className="spinner" />
          ) : isInternal(t.url) ? (
            <InternalIcon url={t.url} />
          ) : icon ? (
            <img src={icon} draggable={false} onError={() => setFavError(true)} />
          ) : (
            <Icon name="globe" size={16} />
          )}
          {(t.audible || t.muted) && t.pinned && <span className="pin-audio-dot" />}
        </div>
        {t.ghost && <span className="tab-ghost" title="Ghost tab: own cookies and storage, erased when closed"><Icon name="ghost" size={13} /></span>}
        {(!t.pinned || vertical) && <span className="tab-title">{t.title || t.url}</span>}
        {(t.audible || t.muted) && (!t.pinned || vertical) && (
          <button className="tab-btn tab-audio" title={t.muted ? 'Unmute tab' : 'Mute tab'} onClick={() => toggleMute(t.id)}>
            <Icon name={t.muted ? 'volumeOff' : 'volume'} size={14} />
          </button>
        )}
        {(!t.pinned || vertical) && (
          <button className="tab-btn tab-close" title="Close tab" onClick={() => closeTab(t.id)}>
            <Icon name="close" size={14} />
          </button>
        )}
      </div>
    </div>
  )
})

function InternalIcon({ url }: { url: string }): React.JSX.Element {
  const map: Record<string, Parameters<typeof Icon>[0]['name']> = {
    'qou://settings': 'settings',
    'qou://history': 'history',
    'qou://bookmarks': 'bookmark',
    'qou://downloads': 'download'
  }
  const name = map[url]
  return name ? <Icon name={name} size={16} className="internal-ico" /> : <QouLogo size={16} />
}
