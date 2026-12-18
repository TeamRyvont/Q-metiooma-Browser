import { useSyncExternalStore } from 'react'
import type { WebviewTag } from 'electron'
import type { State, Tab, UiState, Settings, SiteShields } from './types'
import { NEWTAB, isInternal, toUrl, internalTitles, getEngine, isOnionUrl, setCustomEngines } from './url'

// ---------------------------------------------------------------------------
// Minimal external store (no extra dependency, no unnecessary re-renders)
// ---------------------------------------------------------------------------
let state: State
const listeners = new Set<() => void>()

export function getState(): State {
  return state
}

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)): void {
  const p = typeof patch === 'function' ? patch(state) : patch
  if (p.settings && p.settings.customEngines !== state.settings.customEngines) setCustomEngines(p.settings.customEngines)
  state = { ...state, ...p }
  listeners.forEach((l) => l())
}

export function initState(s: State): void {
  state = s
  setCustomEngines(s.settings.customEngines)
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state))
}

export function onStateChange(l: () => void): () => void {
  return subscribe(l)
}

export function setUi(patch: Partial<UiState>): void {
  setState((s) => ({ ui: { ...s.ui, ...patch } }))
}

export function closePopups(): void {
  const ui = state.ui
  if (ui.menu || ui.downloads || ui.palette || ui.siteInfo || ui.shields || ui.workspaces) {
    setUi({ menu: false, downloads: false, palette: false, siteInfo: false, shields: false, workspaces: false })
  }
}

// ---------------------------------------------------------------------------
// Webview registry
// ---------------------------------------------------------------------------
const webviews = new Map<string, WebviewTag>()
const ready = new Set<string>()

export function registerWebview(id: string, wv: WebviewTag): void {
  webviews.set(id, wv)
}
export function unregisterWebview(id: string): void {
  webviews.delete(id)
  ready.delete(id)
}
export function markReady(id: string): void {
  ready.add(id)
}
export function getWebview(id: string): WebviewTag | null {
  return ready.has(id) ? webviews.get(id) ?? null : null
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
let seq = 0
const uid = (): string => Math.random().toString(36).slice(2, 10)

export function activeTab(): Tab | undefined {
  return state.tabs.find((t) => t.id === state.activeId)
}

export function getTab(id: string): Tab | undefined {
  return state.tabs.find((t) => t.id === id)
}

export function updateTab(id: string, patch: Partial<Tab>): void {
  setState((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t)) }))
}

export function makeTab(url: string, extra: Partial<Tab> = {}): Tab {
  const internal = isInternal(url)
  return {
    id: uid(),
    seq: seq++,
    url,
    webUrl: internal ? '' : url,
    hasWeb: !internal,
    title: internal ? internalTitles[url] ?? 'Q-metiooma Browser' : url,
    loading: !internal,
    canBack: false,
    canFwd: false,
    pinned: false,
    muted: false,
    audible: false,
    sleeping: false,
    lastActive: Date.now(),
    zoom: 0,
    blocked: 0,
    ...extra
  }
}

/** New Identity: every tab of a Tor window closes and a fresh New Tab takes their place. */
export function resetTorTabs(): void {
  const fresh = makeTab(NEWTAB)
  setState({ tabs: [fresh], activeId: fresh.id, split: null, closed: [] })
  toast('New identity: new Tor circuits, cookies and site data cleared')
}

/** Search engine for this window. Tor windows use DuckDuckGo, which works over Tor without captchas. */
export function searchEngine(): string {
  return state.init.tor ? 'duckduckgo' : state.settings.searchEngine
}

/**
 * .onion addresses only open in Tor windows. Elsewhere this offers to open
 * one instead and returns true (the caller must not load the URL).
 */
export function divertOnion(url: string): boolean {
  if (state.init.tor || !isOnionUrl(url)) return false
  toast('Onion sites open only in a Tor window', 'Open in Tor window', () => window.qou.invoke('window:new', { tor: true, url }))
  return true
}

export function newTab(url: string = NEWTAB, opts: { background?: boolean; index?: number; openerId?: string; pinned?: boolean; ghost?: boolean } = {}): string {
  if (divertOnion(url)) return state.activeId
  // Tor windows already isolate everything; ghost tabs are for normal and Incognito windows.
  const ghost = opts.ghost && !state.init.tor ? newGhostPartition() : undefined
  const tab = makeTab(url, { openerId: opts.openerId, pinned: !!opts.pinned && !ghost, ghost })
  setState((s) => {
    const tabs = [...s.tabs]
    let index = opts.index
    if (index === undefined) {
      if (opts.openerId) {
        // Chrome opens links right after the opener (and after its other children).
        const openerIdx = tabs.findIndex((t) => t.id === opts.openerId)
        let i = openerIdx + 1
        while (i < tabs.length && tabs[i].openerId === opts.openerId) i++
        index = i
      } else index = tabs.length
    }
    const firstUnpinned = tabs.findIndex((t) => !t.pinned)
    if (!tab.pinned && firstUnpinned >= 0 && index < firstUnpinned) index = firstUnpinned
    tabs.splice(index, 0, tab)
    return {
      tabs,
      activeId: opts.background ? s.activeId : tab.id,
      split: opts.background ? s.split : null
    }
  })
  if (!opts.background && url === NEWTAB) setTimeout(() => setUi({ focusOmnibox: Date.now() }), 30)
  if (!opts.background && !isInternal(url)) offerDuplicate(tab.id, url, true)
  return tab.id
}

export function activate(id: string): void {
  const tab = getTab(id)
  if (!tab || tab.closing) return
  setState((s) => ({
    activeId: id,
    split: s.split && (s.split.a === id || s.split.b === id) ? s.split : null,
    tabs: s.tabs.map((t) => (t.id === id ? { ...t, lastActive: Date.now(), sleeping: false } : t)),
    ui: { ...s.ui, find: false, siteInfo: false, shields: false }
  }))
}

function newGhostPartition(): string {
  return `qou-ghost-${crypto.randomUUID().replace(/-/g, '')}`
}

/** Opens a ghost tab: its own cookies, storage and cache, erased when it closes. */
export function newGhostTab(url: string = NEWTAB): string {
  return newTab(url, { ghost: true })
}

/** Closes a tab. `remember` adds it to the reopen-closed-tab list. */
export function closeTab(id: string, remember = true): void {
  const s = state
  const idx = s.tabs.findIndex((t) => t.id === id)
  if (idx < 0) return
  const tab = s.tabs[idx]
  if (tab.closing) return
  // A ghost tab leaves nothing behind: no reopen entry, and its partition is wiped.
  if (tab.ghost) {
    remember = false
    const name = tab.ghost
    setTimeout(() => window.qou.invoke('ghost:destroy', name), 400)
  }
  const remaining = s.tabs.filter((t) => t.id !== id && !t.closing)
  if (remaining.length === 0) {
    // Other workspaces still hold tabs: keep the window, give this one a fresh tab.
    if (s.workspaces.length > 1) {
      newTab(NEWTAB)
      closeTab(id, remember)
      return
    }
    window.qou.invoke('window:action', 'close')
    return
  }
  const closed = remember ? [{ url: tab.webUrl || tab.url, title: tab.title, pinned: tab.pinned, index: idx }, ...s.closed].slice(0, 25) : s.closed
  let activeId = s.activeId
  if (activeId === id) {
    const opener = tab.openerId && remaining.find((t) => t.id === tab.openerId)
    const right = s.tabs.slice(idx + 1).find((t) => !t.closing)
    const left = [...s.tabs.slice(0, idx)].reverse().find((t) => !t.closing)
    activeId = (right && right.openerId === tab.openerId && tab.openerId ? right : opener || right || left)!.id
  }
  const split = s.split && (s.split.a === id || s.split.b === id) ? null : s.split
  const animate = s.settings.animations
  setState({
    tabs: s.tabs.map((t) => (t.id === id ? { ...t, closing: true } : t.id === activeId ? { ...t, sleeping: false, lastActive: Date.now() } : t)),
    activeId,
    split,
    closed
  })
  setTimeout(() => setState((st) => ({ tabs: st.tabs.filter((t) => t.id !== id) })), animate ? 170 : 0)
}

export function closeTabs(ids: string[]): void {
  ids.forEach((id) => closeTab(id))
}

export function reopenClosed(): void {
  const [last, ...rest] = state.closed
  if (!last) return
  setState({ closed: rest })
  newTab(last.url, { index: Math.min(last.index, state.tabs.length), pinned: last.pinned })
}

export function moveTab(id: string, toIndex: number): void {
  setState((s) => {
    const tabs = [...s.tabs]
    const from = tabs.findIndex((t) => t.id === id)
    if (from < 0) return {}
    const [t] = tabs.splice(from, 1)
    tabs.splice(Math.max(0, Math.min(toIndex, tabs.length)), 0, t)
    return { tabs }
  })
}

export function togglePin(id: string): void {
  setState((s) => {
    const tabs = [...s.tabs]
    const i = tabs.findIndex((t) => t.id === id)
    const t = { ...tabs[i], pinned: !tabs[i].pinned }
    tabs.splice(i, 1)
    const firstUnpinned = tabs.findIndex((x) => !x.pinned)
    tabs.splice(firstUnpinned < 0 ? tabs.length : firstUnpinned, 0, t)
    return { tabs }
  })
}

export function toggleMute(id: string): void {
  const t = getTab(id)
  if (!t) return
  getWebview(id)?.setAudioMuted(!t.muted)
  updateTab(id, { muted: !t.muted })
}

export function duplicateTab(id: string): void {
  const t = getTab(id)
  if (!t) return
  const idx = state.tabs.findIndex((x) => x.id === id)
  newTab(t.webUrl && !isInternal(t.url) ? t.webUrl : t.url, { index: idx + 1, pinned: t.pinned, ghost: !!t.ghost })
}

export function setGroup(id: string, color: string | undefined): void {
  updateTab(id, { group: color })
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
/** Comparable form of a page address: no fragment, no trailing slash. */
function pageKey(url: string): string {
  try {
    const u = new URL(url)
    if (!/^https?:$/.test(u.protocol)) return ''
    u.hash = ''
    return u.toString().replace(/\/$/, '').replace(/^http:/, 'https:')
  } catch {
    return ''
  }
}

/** Another open tab showing this page, if any (ghost tabs never count). */
export function findDuplicate(url: string, exceptId: string): Tab | undefined {
  const key = pageKey(url)
  if (!key) return undefined
  return state.tabs.find((t) => t.id !== exceptId && !t.closing && !t.ghost && t.hasWeb && pageKey(t.webUrl || t.url) === key)
}

/** Duplicate-tab check: offers to switch instead of keeping two copies of a page. */
function offerDuplicate(id: string, url: string, wasBlank: boolean): void {
  if (!state.settings.duplicateTabs || getTab(id)?.ghost) return
  const dup = findDuplicate(url, id)
  if (!dup) return
  toast('This page is already open in another tab', 'Switch to it', () => {
    activate(dup.id)
    if (wasBlank) closeTab(id, false)
    else goBack(id)
  })
}

export function closeDuplicateTabs(): number {
  const seen = new Set<string>()
  const extra: string[] = []
  // Keep the active tab and pinned tabs; close later copies of the same page.
  const order = [...state.tabs].sort((a, b) => Number(b.id === state.activeId) - Number(a.id === state.activeId) || Number(b.pinned) - Number(a.pinned))
  for (const t of order) {
    if (t.closing || t.ghost || !t.hasWeb) continue
    const key = pageKey(t.webUrl || t.url)
    if (!key) continue
    if (seen.has(key)) extra.push(t.id)
    else seen.add(key)
  }
  extra.forEach((x) => closeTab(x))
  return extra.length
}

export function navigate(id: string, input: string): void {
  const t = getTab(id)
  if (!t) return
  const url = toUrl(input, searchEngine())
  if (divertOnion(url)) return
  offerDuplicate(id, url, !t.hasWeb && isInternal(t.url))
  if (isInternal(url)) {
    updateTab(id, { url, title: internalTitles[url] ?? 'Q-metiooma Browser', favicon: undefined, error: undefined, crashed: false, loading: false })
    return
  }
  const wv = getWebview(id)
  updateTab(id, {
    url,
    error: undefined,
    crashed: false,
    loading: true,
    fromInternal: !t.hasWeb && isInternal(t.url) ? t.url : t.fromInternal,
    ...(wv ? {} : { hasWeb: true, webUrl: url, sleeping: false })
  })
  if (wv) wv.loadURL(url).catch(() => {})
}

export function goHome(id = state.activeId): void {
  navigate(id, state.settings.homepage || NEWTAB)
}

export function goBack(id = state.activeId): void {
  const t = getTab(id)
  const wv = getWebview(id)
  if (!t) return
  if (isInternal(t.url) && t.hasWeb && wv) {
    // Leaving an internal page shown over a web page.
    updateTab(id, { url: wv.getURL(), title: wv.getTitle() })
    return
  }
  if (wv?.canGoBack()) wv.goBack()
  else if (t.fromInternal) updateTab(id, { url: t.fromInternal, title: internalTitles[t.fromInternal] ?? 'Q-metiooma Browser', loading: false })
}

export function goForward(id = state.activeId): void {
  const wv = getWebview(id)
  const t = getTab(id)
  if (t && isInternal(t.url) && t.hasWeb && wv) {
    updateTab(id, { url: wv.getURL(), title: wv.getTitle() })
    return
  }
  if (wv?.canGoForward()) wv.goForward()
}

export function reload(id = state.activeId, hard = false): void {
  const t = getTab(id)
  if (!t) return
  if (t.crashed || t.error) {
    updateTab(id, { crashed: false, error: undefined })
    const wv = getWebview(id)
    if (wv) wv.loadURL(t.error?.url || t.webUrl || t.url).catch(() => {})
    return
  }
  const wv = getWebview(id)
  if (!wv) return
  if (hard) wv.reloadIgnoringCache()
  else wv.reload()
}

export function stop(id = state.activeId): void {
  getWebview(id)?.stop()
}

export function zoom(id: string, dir: 1 | -1 | 0): void {
  const wv = getWebview(id)
  const t = getTab(id)
  if (!wv || !t) return
  const z = dir === 0 ? 0 : Math.max(-5, Math.min(5, t.zoom + dir * 0.5))
  wv.setZoomLevel(z)
  updateTab(id, { zoom: z })
  const pct = Math.round(Math.pow(1.2, z) * 100)
  toast(`Zoom ${pct}%`)
}

// ---------------------------------------------------------------------------
// Split view
// ---------------------------------------------------------------------------
export function toggleSplit(): void {
  const s = state
  if (s.split) {
    setState({ split: null })
    return
  }
  const visible = s.tabs.filter((t) => !t.closing)
  const idx = visible.findIndex((t) => t.id === s.activeId)
  let other = visible[idx + 1] ?? visible[idx - 1]
  if (!other) {
    const id = newTab(NEWTAB, { background: true })
    other = getTab(id)!
  }
  setState((st) => ({
    split: { a: st.activeId, b: other.id },
    tabs: st.tabs.map((t) => (t.id === other.id ? { ...t, sleeping: false, lastActive: Date.now() } : t))
  }))
}

export function splitWith(id: string): void {
  if (id === state.activeId) return
  setState((st) => ({
    split: { a: st.activeId, b: id },
    tabs: st.tabs.map((t) => (t.id === id ? { ...t, sleeping: false, lastActive: Date.now() } : t))
  }))
}

// ---------------------------------------------------------------------------
// Workspaces: named sets of tabs. Only the current one is live; the others are
// parked with their tabs asleep, so a workspace costs no memory until you open it.
// ---------------------------------------------------------------------------
export const WORKSPACE_COLORS = ['#1a73e8', '#1e8e3e', '#d93025', '#f9ab00', '#9334e6', '#d01884', '#007b83', '#fa903e']

function park(t: Tab): Tab {
  return { ...t, sleeping: t.hasWeb || t.sleeping, loading: false, audible: false, wcId: undefined, reader: undefined, blocked: 0 }
}

export function workspaceTabCount(id: string): number {
  if (id === state.wsId) return state.tabs.filter((t) => !t.closing).length
  return state.parked[id]?.tabs.length ?? 0
}

/** `keepPanel` leaves the workspace panel open (used when the panel itself creates a workspace). */
export function switchWorkspace(id: string, keepPanel = false): void {
  const s = state
  if (id === s.wsId || !s.workspaces.some((w) => w.id === id)) return
  const parked = { ...s.parked, [s.wsId]: { tabs: s.tabs.filter((t) => !t.closing).map(park), activeId: s.activeId } }
  const target = parked[id]
  delete parked[id]
  let tabs = target?.tabs ?? []
  if (!tabs.length) tabs = [makeTab(NEWTAB)]
  const activeId = tabs.some((t) => t.id === target?.activeId) ? target!.activeId : tabs[0].id
  tabs = tabs.map((t) => (t.id === activeId ? { ...t, sleeping: false, lastActive: Date.now() } : t))
  setState({
    tabs,
    activeId,
    wsId: id,
    parked,
    split: null,
    ui: { ...s.ui, workspaces: keepPanel && s.ui.workspaces, find: false, siteInfo: false, shields: false }
  })
}

export function createWorkspace(name?: string, switchTo = true, keepPanel = false): string {
  const used = new Set(state.workspaces.map((w) => w.color))
  const color = WORKSPACE_COLORS.find((c) => !used.has(c)) ?? WORKSPACE_COLORS[state.workspaces.length % WORKSPACE_COLORS.length]
  const ws = { id: uid(), name: name?.trim().slice(0, 40) || `Workspace ${state.workspaces.length + 1}`, color }
  setState((s) => ({ workspaces: [...s.workspaces, ws] }))
  if (switchTo) switchWorkspace(ws.id, keepPanel)
  return ws.id
}

export function updateWorkspace(id: string, patch: { name?: string; color?: string }): void {
  const name = patch.name?.trim().slice(0, 40)
  setState((s) => ({
    workspaces: s.workspaces.map((w) => (w.id === id ? { ...w, ...(name ? { name } : {}), ...(patch.color ? { color: patch.color } : {}) } : w))
  }))
}

/** Deletes a workspace and the tabs in it. The last workspace cannot be deleted. */
export function deleteWorkspace(id: string): void {
  if (state.workspaces.length < 2) return
  if (id === state.wsId) switchWorkspace(state.workspaces.find((w) => w.id !== id)!.id)
  setState((s) => {
    const parked = { ...s.parked }
    delete parked[id]
    return { workspaces: s.workspaces.filter((w) => w.id !== id), parked }
  })
}

export function moveTabToWorkspace(tabId: string, wsId: string): void {
  const s = state
  const t = getTab(tabId)
  if (!t || t.closing || wsId === s.wsId || !s.workspaces.some((w) => w.id === wsId)) return
  const dest = s.parked[wsId] ?? { tabs: [], activeId: '' }
  // A new id: the original lingers here for the close animation.
  const moved = park({ ...t, id: uid(), openerId: undefined, group: undefined })
  setState({ parked: { ...s.parked, [wsId]: { tabs: [...dest.tabs, moved], activeId: dest.activeId || moved.id } } })
  closeTab(tabId, false)
  const name = s.workspaces.find((w) => w.id === wsId)?.name
  toast(`Moved to “${name}”`, 'Go there', () => switchWorkspace(wsId))
}

// ---------------------------------------------------------------------------
// Shields (per-site ad blocking and pop-up settings, stored in the main process)
// ---------------------------------------------------------------------------
/** Same key as the main process: hostname without a leading www, web pages only. */
export function siteKey(url: string): string {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return ''
    return u.hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export async function setSiteShields(key: string, patch: SiteShields): Promise<void> {
  const next = await window.qou.invoke('shields:set', key, patch)
  setState({ shields: next })
}

// ---------------------------------------------------------------------------
// Reader mode
// ---------------------------------------------------------------------------
export async function toggleReader(id = state.activeId): Promise<void> {
  const t = getTab(id)
  if (!t) return
  if (t.reader) {
    updateTab(id, { reader: undefined })
    return
  }
  const wv = getWebview(id)
  if (!wv || !/^https?:/i.test(t.url) || t.error || t.crashed) {
    toast('Reader mode works on web pages')
    return
  }
  try {
    const [html, url] = (await wv.executeJavaScript('[document.documentElement.outerHTML, location.href]')) as [string, string]
    const { extractArticle } = await import('./reader')
    const doc = extractArticle(String(html), String(url))
    // The user may have navigated away while we were reading the page.
    if (getTab(id)?.url !== t.url) return
    if (!doc) {
      toast('Reader mode isn’t available for this page')
      return
    }
    updateTab(id, { reader: doc })
  } catch {
    toast('Reader mode isn’t available for this page')
  }
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------
let toastTimer: ReturnType<typeof setTimeout> | null = null
export function toast(text: string, actionLabel?: string, action?: () => void): void {
  if (toastTimer) clearTimeout(toastTimer)
  setUi({ toast: { id: Date.now(), text, actionLabel, action } })
  toastTimer = setTimeout(() => setUi({ toast: null }), actionLabel ? 5000 : 1800)
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  setState((s) => ({ settings: { ...s.settings, ...patch } }))
  const next = await window.qou.invoke('settings:set', patch)
  setState({ settings: next })
}

export async function toggleBookmark(id = state.activeId): Promise<void> {
  const t = getTab(id)
  if (!t || isInternal(t.url)) return
  const was = state.bookmarks.some((b) => b.url === t.url)
  const list = await window.qou.invoke('bookmarks:toggle', { url: t.url, title: t.title, favicon: t.favicon })
  setState({ bookmarks: list })
  toast(was ? 'Bookmark removed' : 'Bookmarked ★', was ? undefined : 'Undo', () => toggleBookmark(id))
}

export function engineName(): string {
  return getEngine(searchEngine()).name
}

/** Puts tabs to sleep after inactivity to save memory (like Chrome Memory Saver). */
export function sleepInactiveTabs(): void {
  const mins = state.settings.tabSleepMinutes
  if (!mins) return
  const cutoff = Date.now() - mins * 60_000
  const keep = new Set([state.activeId, state.split?.a, state.split?.b])
  const toSleep = state.tabs.filter((t) => !keep.has(t.id) && t.hasWeb && !t.sleeping && !t.audible && t.lastActive < cutoff)
  if (!toSleep.length) return
  const ids = new Set(toSleep.map((t) => t.id))
  setState((s) => ({ tabs: s.tabs.map((t) => (ids.has(t.id) ? { ...t, sleeping: true, loading: false } : t)) }))
}
