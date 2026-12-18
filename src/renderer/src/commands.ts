import {
  getState, setState, setUi, activeTab, activate, newTab, closeTab, reopenClosed, navigate, goBack, goForward,
  reload, goHome, zoom, toggleSplit, toggleBookmark, getWebview, toast, updateSettings, toggleMute, togglePin,
  duplicateTab, closePopups, toggleReader, createWorkspace, newGhostTab, closeDuplicateTabs
} from './store'
import { NEWTAB, isInternal } from './url'
import type { IconName } from './icons'

export function openInternal(url: string): void {
  const s = getState()
  const existing = s.tabs.find((t) => t.url === url && !t.closing)
  if (existing) return activate(existing.id)
  const cur = activeTab()
  if (cur && cur.url === NEWTAB && !cur.hasWeb) navigate(cur.id, url)
  else newTab(url)
}

/** Opens Settings and scrolls to a section once the (lazily loaded) page has rendered it. */
export function openSettingsAt(section: string): void {
  openInternal('qou://settings')
  let tries = 0
  const go = (): void => {
    const el = document.getElementById(section)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    else if (tries++ < 40) setTimeout(go, 50)
  }
  setTimeout(go, 50)
}

function visibleTabs() {
  return getState().tabs.filter((t) => !t.closing)
}

function switchBy(delta: number): void {
  const tabs = visibleTabs()
  const i = tabs.findIndex((t) => t.id === getState().activeId)
  if (i < 0 || tabs.length < 2) return
  activate(tabs[(i + delta + tabs.length) % tabs.length].id)
}

function wcId(): number | undefined {
  const t = activeTab()
  return t && !isInternal(t.url) ? t.wcId : undefined
}

export function runCommand(cmd: string): void {
  const s = getState()
  const tab = activeTab()
  const id = s.activeId

  if (/^tab-[1-8]$/.test(cmd)) {
    const t = visibleTabs()[Number(cmd.slice(4)) - 1]
    if (t) activate(t.id)
    return
  }

  switch (cmd) {
    case 'new-tab': closePopups(); newTab(); break
    case 'new-window': window.qou.invoke('window:new', {}); break
    case 'new-incognito': window.qou.invoke('window:new', { incognito: true }); break
    case 'new-tor-window': window.qou.invoke('window:new', { tor: true }); break
    case 'new-ghost-tab': if (!getState().init.tor) newGhostTab(); break
    case 'panic': closePopups(); window.qou.invoke('panic:run'); break
    case 'close-duplicates': {
      const n = closeDuplicateTabs()
      toast(n ? `Closed ${n} duplicate ${n === 1 ? 'tab' : 'tabs'}` : 'No duplicate tabs')
      break
    }
    case 'tor-center': closePopups(); newTab('qou://tor'); break
    case 'guard': closePopups(); newTab('qou://guard'); break
    case 'tor-new-identity':
      window.qou.invoke('tor:new-identity').then((r: { ok: boolean; error?: string }) => {
        if (!r.ok) toast(`New identity failed: ${r.error}`)
      })
      break
    case 'close-tab': if (tab) closeTab(tab.id); break
    case 'reopen-tab': reopenClosed(); break
    case 'next-tab': switchBy(1); break
    case 'prev-tab': switchBy(-1); break
    case 'tab-last': { const t = visibleTabs(); if (t.length) activate(t[t.length - 1].id); break }
    case 'focus-omnibox':
    case 'focus-search': closePopups(); setUi({ focusOmnibox: Date.now() }); break
    case 'reload': reload(id); break
    case 'hard-reload': reload(id, true); break
    case 'back': goBack(id); break
    case 'forward': goForward(id); break
    case 'home': goHome(id); break
    case 'find':
      if (tab && !isInternal(tab.url)) setUi({ find: true })
      setTimeout(() => document.querySelector<HTMLInputElement>('.findbar input')?.select(), 20)
      break
    case 'find-next':
    case 'find-prev': {
      const wv = getWebview(id)
      if (wv && s.ui.findText) wv.findInPage(s.ui.findText, { forward: cmd === 'find-next', findNext: false })
      break
    }
    case 'bookmark': toggleBookmark(id); break
    case 'history': openInternal('qou://history'); break
    case 'downloads': openInternal('qou://downloads'); break
    case 'bookmarks': openInternal('qou://bookmarks'); break
    case 'settings': openInternal('qou://settings'); break
    case 'clear-data': openSettingsAt('privacy'); break
    case 'import-data': openSettingsAt('import'); break
    case 'reader': toggleReader(id); break
    case 'new-workspace': closePopups(); createWorkspace(); break
    case 'workspaces': setUi({ workspaces: !s.ui.workspaces, menu: false, downloads: false, siteInfo: false, shields: false }); break
    case 'palette': setUi({ palette: !s.ui.palette, menu: false, downloads: false }); break
    case 'tab-search': setUi({ palette: true, menu: false, downloads: false }); break
    case 'print': if (wcId()) window.qou.invoke('tab:print', wcId()); break
    case 'pdf': if (wcId()) window.qou.invoke('tab:pdf', wcId()); break
    case 'save-page': if (wcId()) window.qou.invoke('tab:save', wcId()); break
    case 'view-source': if (tab?.webUrl && !isInternal(tab.url)) newTab('view-source:' + tab.webUrl, { openerId: tab.id }); break
    case 'zoom-in': zoom(id, 1); break
    case 'zoom-out': zoom(id, -1); break
    case 'zoom-reset': zoom(id, 0); break
    case 'split-view': toggleSplit(); break
    case 'devtools': if (wcId()) window.qou.invoke('tab:devtools', wcId()); break
    case 'screenshot':
      if (wcId()) {
        window.qou.invoke('tab:screenshot', wcId()).then((file: string | null) => {
          if (file) toast('Screenshot saved & copied', 'Show', () => window.qou.invoke('shell:show', file))
        })
      }
      break
    case 'fullscreen': window.qou.invoke('window:action', 'fullscreen'); break
    case 'toggle-bookmarks-bar': updateSettings({ showBookmarksBar: !s.settings.showBookmarksBar }); break
    case 'toggle-vertical-tabs': updateSettings({ verticalTabs: !s.settings.verticalTabs }); break
    case 'toggle-theme': {
      const dark = document.documentElement.dataset.theme === 'dark'
      updateSettings({ theme: dark ? 'light' : 'dark' })
      break
    }
    case 'toggle-adblock':
      updateSettings({ adblock: !s.settings.adblock })
      toast(s.settings.adblock ? 'Ad blocker off' : 'Ad blocker on')
      break
    case 'mute-tab': if (tab) toggleMute(tab.id); break
    case 'pin-tab': if (tab) togglePin(tab.id); break
    case 'duplicate-tab': if (tab) duplicateTab(tab.id); break
    case 'sleep-tabs': {
      const keep = new Set([s.activeId, s.split?.a, s.split?.b])
      setState((st) => ({ tabs: st.tabs.map((t) => (keep.has(t.id) || !t.hasWeb || t.audible ? t : { ...t, sleeping: true })) }))
      toast('Background tabs are sleeping to save memory')
      break
    }
    case 'quit': window.qou.invoke('window:action', 'quit'); break
  }
}

export interface PaletteCommand {
  id: string
  label: string
  icon: IconName
  shortcut?: string
}

const mod = navigator.platform.toLowerCase().includes('mac') ? '⌘' : 'Ctrl+'

export const paletteCommands: PaletteCommand[] = [
  { id: 'new-tab', label: 'New tab', icon: 'add', shortcut: `${mod}T` },
  { id: 'new-window', label: 'New window', icon: 'window', shortcut: `${mod}N` },
  { id: 'new-incognito', label: 'New incognito window', icon: 'incognito', shortcut: `${mod}Shift+N` },
  { id: 'new-tor-window', label: 'New Tor window', icon: 'onion', shortcut: 'Alt+Shift+N' },
  { id: 'tor-center', label: 'Tor Control Center', icon: 'onion' },
  { id: 'guard', label: 'Q-Guard: permissions, trackers, memory', icon: 'shield' },
  { id: 'new-ghost-tab', label: 'New ghost tab', icon: 'ghost', shortcut: 'Alt+Shift+G' },
  { id: 'close-duplicates', label: 'Close duplicate tabs', icon: 'tabs' },
  { id: 'panic', label: 'Panic Mode', icon: 'warning', shortcut: `${mod}Alt+Shift+P` },
  { id: 'tor-new-identity', label: 'Tor: new identity', icon: 'onion' },
  { id: 'reopen-tab', label: 'Reopen closed tab', icon: 'history', shortcut: `${mod}Shift+T` },
  { id: 'split-view', label: 'Toggle split view', icon: 'split', shortcut: `${mod}\\` },
  { id: 'reader', label: 'Toggle reader mode', icon: 'reader', shortcut: 'F9' },
  { id: 'new-workspace', label: 'New workspace', icon: 'layers' },
  { id: 'workspaces', label: 'Switch workspace…', icon: 'layers' },
  { id: 'import-data', label: 'Import bookmarks and history', icon: 'import' },
  { id: 'toggle-vertical-tabs', label: 'Toggle vertical tabs', icon: 'sidebar' },
  { id: 'screenshot', label: 'Take screenshot of page', icon: 'camera', shortcut: `${mod}Shift+S` },
  { id: 'pdf', label: 'Save page as PDF', icon: 'pdf' },
  { id: 'print', label: 'Print…', icon: 'print', shortcut: `${mod}P` },
  { id: 'find', label: 'Find in page', icon: 'search', shortcut: `${mod}F` },
  { id: 'bookmark', label: 'Bookmark this page', icon: 'star', shortcut: `${mod}D` },
  { id: 'duplicate-tab', label: 'Duplicate tab', icon: 'copy' },
  { id: 'pin-tab', label: 'Pin / unpin tab', icon: 'pin' },
  { id: 'mute-tab', label: 'Mute / unmute tab', icon: 'volumeOff' },
  { id: 'sleep-tabs', label: 'Put background tabs to sleep', icon: 'sleep' },
  { id: 'toggle-theme', label: 'Toggle dark mode', icon: 'moon' },
  { id: 'toggle-adblock', label: 'Toggle ad blocker', icon: 'shield' },
  { id: 'toggle-bookmarks-bar', label: 'Show / hide bookmarks bar', icon: 'bookmark', shortcut: `${mod}Shift+B` },
  { id: 'history', label: 'History', icon: 'history', shortcut: `${mod}H` },
  { id: 'downloads', label: 'Downloads', icon: 'download', shortcut: `${mod}J` },
  { id: 'bookmarks', label: 'Bookmark manager', icon: 'bookmark', shortcut: `${mod}Shift+O` },
  { id: 'settings', label: 'Settings', icon: 'settings', shortcut: `${mod},` },
  { id: 'clear-data', label: 'Clear browsing data', icon: 'trash' },
  { id: 'devtools', label: 'Developer tools', icon: 'code', shortcut: 'F12' },
  { id: 'view-source', label: 'View page source', icon: 'code', shortcut: `${mod}U` },
  { id: 'fullscreen', label: 'Full screen', icon: 'fullscreen', shortcut: 'F11' },
  { id: 'zoom-in', label: 'Zoom in', icon: 'add', shortcut: `${mod}+` },
  { id: 'zoom-out', label: 'Zoom out', icon: 'remove', shortcut: `${mod}-` },
  { id: 'zoom-reset', label: 'Reset zoom', icon: 'search', shortcut: `${mod}0` }
]
