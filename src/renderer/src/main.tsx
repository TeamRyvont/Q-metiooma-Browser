import { createRoot } from 'react-dom/client'
import { App } from './App'
import { initState, makeTab, WORKSPACE_COLORS } from './store'
import { NEWTAB } from './url'
import type { Tab, WorkspaceMeta, ParkedWorkspace } from './types'
import '@fontsource-variable/inter/wght.css'
import './styles.css'

async function boot(): Promise<void> {
  const info = await window.qou.invoke('app:init')
  const start: { url: string; title: string; pinned: boolean }[] = info.startTabs ?? []
  let tabs: Tab[] = start.map((t, i) =>
    makeTab(t.url || NEWTAB, {
      title: t.title || t.url,
      pinned: !!t.pinned,
      // Restored background tabs stay asleep until you open them: fast startup.
      sleeping: i !== info.startActive && !/^qou:/.test(t.url),
      loading: i === info.startActive && !/^qou:/.test(t.url)
    })
  )
  if (!tabs.length) tabs = [makeTab(NEWTAB)]
  const active = tabs[info.startActive] ?? tabs[0]
  tabs = [...tabs.filter((t) => t.pinned), ...tabs.filter((t) => !t.pinned)]

  // Workspaces: the current one's tabs are above; the others come back parked and asleep.
  type SavedWs = WorkspaceMeta & { tabs: { url: string; title: string; pinned: boolean }[]; active: number }
  const savedWs: SavedWs[] = Array.isArray(info.startWorkspaces) ? info.startWorkspaces : []
  let workspaces: WorkspaceMeta[] = savedWs
    .filter((w) => w && typeof w.id === 'string')
    .map((w, i) => ({ id: w.id, name: String(w.name || `Workspace ${i + 1}`), color: String(w.color || WORKSPACE_COLORS[i % WORKSPACE_COLORS.length]) }))
  let wsId: string = info.startCurrent
  if (!workspaces.length) workspaces = [{ id: 'personal', name: 'Personal', color: WORKSPACE_COLORS[0] }]
  if (!workspaces.some((w) => w.id === wsId)) wsId = workspaces[0].id
  const parked: Record<string, ParkedWorkspace> = {}
  for (const w of savedWs) {
    if (w.id === wsId || !Array.isArray(w.tabs) || !w.tabs.length) continue
    const wt = w.tabs.map((t) => makeTab(t.url || NEWTAB, { title: t.title || t.url, pinned: !!t.pinned, sleeping: !/^qou:/.test(t.url), loading: false }))
    parked[w.id] = { tabs: wt, activeId: (wt[w.active] ?? wt[0]).id }
  }

  initState({
    tabs,
    activeId: active.id,
    split: null,
    closed: [],
    settings: info.settings,
    bookmarks: info.bookmarks,
    downloads: info.downloads,
    workspaces,
    wsId,
    parked,
    shields: info.shields ?? {},
    tor: info.torStatus,
    torSeenReady: info.torStatus?.state === 'ready',
    init: {
      incognito: info.incognito,
      tor: !!info.tor,
      platform: info.platform,
      version: info.version,
      chrome: info.chrome,
      electron: info.electron,
      partition: info.partition,
      portable: info.portable ?? null
    },
    ui: {
      menu: false,
      downloads: false,
      palette: false,
      find: false,
      findText: '',
      findResult: { active: 0, total: 0 },
      siteInfo: false,
      shields: false,
      workspaces: false,
      fullscreen: info.fullscreen,
      htmlFullscreen: false,
      focusOmnibox: 0,
      toast: null,
      statusUrl: '',
      maximized: info.maximized,
      windowFocused: true
    }
  })
  createRoot(document.getElementById('root')!).render(<App />)
}

boot()
