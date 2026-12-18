import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  dialog,
  ipcMain,
  Menu,
  MenuItemConstructorOptions,
  nativeImage,
  nativeTheme,
  net,
  session,
  Session,
  shell,
  WebContents,
  webContents
} from 'electron'
import { join } from 'path'
import fs from 'fs'
import { initStores, stores, flushAll, Settings, CustomEngine, Bookmark, SessionTab, WindowSession, WorkspaceSession } from './store'
import { setupDownloads, listDownloads, downloadAction } from './downloads'
import { registerAdblockSession, setAdblockEnabled, resetBlockedCount } from './adblock'
import { matchShortcut } from './shortcuts'
import { registerShieldsIpc, popupsBlockedOn } from './shields'
import { detectSources, readSource, mergeBookmarks, mergeHistory } from './importer'
import {
  TOR_PARTITION,
  TOR_UI_PARTITION,
  initTor,
  startTor,
  stopTor,
  restartTor,
  killTorNow,
  newIdentity,
  getTorStatus,
  getTorLogs,
  onTorStatus,
  torCircuits,
  checkTorConnection,
  configureTorSession,
  configureTorUiSession,
  parseBridgeLines
} from './tor'
import { isOnionHost, hostOfUrl } from './onion'
import { registerGuardIpc, savedDecision, remember, logPermission, guardEntries, revokeTemporary, GrantMode } from './guard'
import { observeSession, resetTabNetwork, registerNetworkIpc, networkTotals } from './network'
import { setupPortableMode, portableDataDir, applyDoh, guardHttps, upgradable, registerNetprefsIpc, validDohTemplate } from './netprefs'

const isMac = process.platform === 'darwin'
const NORMAL_PARTITION = 'persist:qou'
const INCOGNITO_PARTITION = 'qou-incognito'

app.setName('Q-metiooma Browser')
// Portable mode must pick the profile folder before anything reads or writes it.
setupPortableMode()

// ---------------------------------------------------------------------------
// Performance & feature flags (must run before the app is ready)
// ---------------------------------------------------------------------------
initStores()
if (stores.settings.data.smoothScrolling) app.commandLine.appendSwitch('enable-smooth-scrolling')
app.commandLine.appendSwitch('enable-gpu-rasterization')
app.commandLine.appendSwitch('enable-zero-copy')
app.commandLine.appendSwitch('enable-features', 'ParallelDownloading,BackForwardCache')

// One running instance: links opened from the OS go to the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit()
}

interface WinMeta {
  /** Private window: nothing is saved. Tor windows are private too. */
  incognito: boolean
  tor: boolean
  startTabs: SessionTab[]
  startActive: number
  startWorkspaces: WorkspaceSession[]
  startCurrent: string
}
const winMeta = new Map<number, WinMeta>()
/** Q-Ghost: each ghost tab has its own throwaway in-memory partition. */
const GHOST_RE = /^qou-ghost-[a-z0-9]{6,40}$/
const ghostPartitions = new Set<string>()
const ghostSessions = new WeakSet<Session>()
const sessionByWin = new Map<number, WindowSession>()
let quitting = false
const configured = new WeakSet<Session>()

function cleanUserAgent(ua: string): string {
  return ua.replace(/\s?(Electron|q-metiooma-browser|Q-metiooma Browser|Q-metiooma|qou-browser|Qou)\/\S+/gi, '')
}

// ---------------------------------------------------------------------------
// Search engines
// ---------------------------------------------------------------------------
const engines = {
  google: { search: 'https://www.google.com/search?q=%s', suggest: 'https://suggestqueries.google.com/complete/search?client=firefox&q=%s' },
  bing: { search: 'https://www.bing.com/search?q=%s', suggest: 'https://api.bing.com/osjson.aspx?query=%s' },
  duckduckgo: { search: 'https://duckduckgo.com/?q=%s', suggest: 'https://duckduckgo.com/ac/?type=list&q=%s' },
  brave: { search: 'https://search.brave.com/search?q=%s', suggest: 'https://search.brave.com/api/suggest?q=%s' }
}

type BuiltinEngine = keyof typeof engines

function customEngine(key: string): CustomEngine | undefined {
  return key.startsWith('custom:') ? stores.settings.data.customEngines.find((c) => 'custom:' + c.id === key) : undefined
}

function isEngine(key: string, list: CustomEngine[]): boolean {
  return typeof key === 'string' && (key in engines || (key.startsWith('custom:') && list.some((c) => 'custom:' + c.id === key)))
}

/** Keeps only well-formed custom engines: a name, a unique keyword, and an http(s) URL with %s. */
function cleanEngines(list: unknown): CustomEngine[] {
  if (!Array.isArray(list)) return []
  const out: CustomEngine[] = []
  const keys = new Set<string>()
  for (const x of list.slice(0, 50)) {
    if (!x || typeof x !== 'object') continue
    const { id, name, keyword, url } = x as Record<string, unknown>
    if (typeof id !== 'string' || !/^[a-z0-9]{4,20}$/.test(id)) continue
    if (typeof name !== 'string' || !name.trim() || name.length > 40) continue
    if (typeof keyword !== 'string' || !/^[\w.@-]{1,20}$/.test(keyword) || keys.has(keyword.toLowerCase())) continue
    if (typeof url !== 'string' || url.length > 500 || !url.includes('%s')) continue
    try {
      if (!/^https?:$/.test(new URL(url.replace(/%s/g, 'x')).protocol)) continue
    } catch {
      continue
    }
    keys.add(keyword.toLowerCase())
    out.push({ id, name: name.trim(), keyword, url })
  }
  return out
}

function searchUrl(q: string): string {
  const key = stores.settings.data.searchEngine
  const custom = customEngine(key)
  if (custom) return custom.url.replace(/%s/g, encodeURIComponent(q))
  const e = engines[key as BuiltinEngine] ?? engines.google
  return e.search.replace('%s', encodeURIComponent(q))
}

// ---------------------------------------------------------------------------
// Sessions (cookies, permissions, downloads, adblock)
// ---------------------------------------------------------------------------
const permissionLabels: Record<string, string> = {
  media: 'use your camera and microphone',
  geolocation: 'know your location',
  notifications: 'show notifications',
  midi: 'use your MIDI devices',
  midiSysex: 'use your MIDI devices',
  'clipboard-read': 'see text and images copied to the clipboard',
  'idle-detection': 'know when you are actively using this device',
  'display-capture': 'share your screen',
  hid: 'connect to HID devices',
  serial: 'connect to serial ports',
  usb: 'connect to USB devices'
}

function configureSession(ses: Session, incognito: boolean): void {
  if (configured.has(ses)) return
  configured.add(ses)
  ses.setUserAgent(cleanUserAgent(ses.getUserAgent()))
  setupDownloads(ses)
  registerAdblockSession(ses)
  observeSession(ses, { private: incognito })

  ses.webRequest.onBeforeSendHeaders((details, cb) => {
    // .onion names must never reach the system's DNS (RFC 7686). This runs before
    // the network transaction starts, so a cancelled request is never resolved.
    if (isOnionHost(hostOfUrl(details.url))) return cb({ cancel: true })
    // HTTPS-only: a plain http page load is stopped before anything is sent; guardHttps reloads it as https.
    if (details.resourceType === 'mainFrame' && stores.settings.data.httpsOnly && upgradable(details.url)) return cb({ cancel: true })
    const headers = details.requestHeaders
    if (stores.settings.data.doNotTrack) {
      headers['DNT'] = '1'
      headers['Sec-GPC'] = '1'
    }
    cb({ requestHeaders: headers })
  })

  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const always = ['fullscreen', 'pointerLock', 'clipboard-sanitized-write', 'window-management', 'speaker-selection']
    if (always.includes(permission)) return callback(true)
    let origin = 'This site'
    try {
      origin = new URL(details.requestingUrl || wc.getURL()).origin
    } catch {
      /* ignore */
    }
    const label = permissionLabels[permission]
    if (!label) {
      logPermission({ origin, permission, decision: 'blocked', how: 'unsupported' })
      return callback(false)
    }
    const key = `${origin}|${permission}`
    if (!incognito) {
      const saved = savedDecision(key)
      if (saved !== undefined) {
        logPermission({ origin, permission, decision: saved ? 'allowed' : 'blocked', how: 'remembered' })
        return callback(saved)
      }
    }
    const host = wc.hostWebContents ?? wc
    const win = BrowserWindow.fromWebContents(host)
    // Q-Guard: grants can end by themselves. Private windows never remember anything.
    const modes: GrantMode[] = ['hour', 'session', 'always']
    const buttons = incognito ? ['Allow', 'Block'] : ['Allow for 1 hour', 'Allow until I quit', 'Always allow', 'Block']
    const opts = {
      type: 'question' as const,
      buttons,
      defaultId: 0,
      cancelId: buttons.length - 1,
      noLink: true,
      title: 'Permission request',
      message: `${origin.replace(/^https?:\/\//, '')} wants to ${label}`,
      detail: incognito ? 'Private window: this decision is not remembered.' : 'Review or revoke site permissions any time in Q-Guard (qou://guard).'
    }
    // Test hook: QOU_TEST_PERMISSION_RESPONSE=<button index> answers without showing the dialog.
    const preset = process.env.QOU_TEST_PERMISSION_RESPONSE
    const p = preset !== undefined ? Promise.resolve({ response: Number(preset) }) : win ? dialog.showMessageBox(win, opts) : dialog.showMessageBox(opts)
    p.then(({ response }) => {
      const allow = response !== buttons.length - 1
      const mode: GrantMode = allow ? modes[response] ?? 'session' : 'always'
      if (!incognito) remember(key, allow, mode)
      logPermission({ origin, permission, decision: allow ? 'allowed' : 'blocked', how: incognito ? 'private window' : 'asked', mode: incognito ? undefined : mode })
      callback(allow)
    })
  })
}

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------
function themeColors(incognito: boolean, tor = false): { frame: string; symbol: string } {
  if (tor) return { frame: '#1d1529', symbol: '#e8eaed' }
  const dark = incognito || nativeTheme.shouldUseDarkColors
  return dark ? { frame: '#202124', symbol: '#e8eaed' } : { frame: '#dfe3e8', symbol: '#202124' }
}

function iconPath(): string | undefined {
  const p = join(app.getAppPath(), 'build', 'icon.png')
  return fs.existsSync(p) ? p : undefined
}

function createWindow(opts: { incognito?: boolean; tor?: boolean; tabs?: SessionTab[]; active?: number; workspaces?: WorkspaceSession[]; current?: string } = {}): BrowserWindow {
  const tor = !!opts.tor
  const incognito = !!opts.incognito || tor
  const colors = themeColors(incognito, tor)
  if (tor) void startTor()
  const focused = BrowserWindow.getFocusedWindow()
  const bounds = focused && !focused.isFullScreen() ? focused.getBounds() : null

  const win = new BrowserWindow({
    width: bounds?.width ?? 1320,
    height: bounds?.height ?? 860,
    x: bounds ? bounds.x + 28 : undefined,
    y: bounds ? bounds.y + 28 : undefined,
    minWidth: 480,
    minHeight: 360,
    show: false,
    title: tor ? 'Q-metiooma Browser (Tor)' : incognito ? 'Q-metiooma Browser (Incognito)' : 'Q-metiooma Browser',
    backgroundColor: colors.frame,
    titleBarStyle: 'hidden',
    ...(isMac
      ? { trafficLightPosition: { x: 14, y: 14 } }
      : { titleBarOverlay: { color: colors.frame, symbolColor: colors.symbol, height: 42 } }),
    icon: iconPath(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      spellcheck: !tor,
      // A Tor window's own UI can only load the app's files (see configureTorUiSession).
      ...(tor ? { partition: TOR_UI_PARTITION } : {})
    }
  })

  winMeta.set(win.id, {
    incognito,
    tor,
    startTabs: opts.tabs ?? [],
    startActive: opts.active ?? 0,
    startWorkspaces: opts.workspaces ?? [],
    startCurrent: opts.current ?? ''
  })
  const id = win.id

  win.once('ready-to-show', () => win.show())
  // Dev helper: QOU_METRICS=1 reports cold start and memory, then quits.
  if (process.env.QOU_METRICS && BrowserWindow.getAllWindows().length === 1) {
    const startedAt = Date.now() - Math.round(process.uptime() * 1000)
    let shownAt = 0
    win.once('ready-to-show', () => (shownAt = Date.now()))
    win.webContents.once('did-finish-load', () => {
      void import('./demo').then((m) => m.runMetrics(win, startedAt, shownAt))
    })
  }
  // Dev helper: QOU_DEMO=dir drives the UI and records stills + video frames.
  const demoDir = process.env.QOU_DEMO
  if (demoDir && BrowserWindow.getAllWindows().length === 1) {
    win.setSize(1280, 820)
    win.webContents.once('did-finish-load', () => {
      void import('./demo').then((m) => m.runDemo(win, demoDir))
    })
  }
  // Dev helper: QOU_SCREENSHOT=path saves a capture of the first window, then quits.
  const shotPath = process.env.QOU_SCREENSHOT
  if (shotPath && BrowserWindow.getAllWindows().length === 1) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const img = await win.webContents.capturePage()
        fs.writeFileSync(shotPath, img.toPNG())
        app.quit()
      }, Number(process.env.QOU_SCREENSHOT_DELAY ?? 5000))
    })
  }
  win.on('enter-full-screen', () => win.webContents.send('window:fullscreen', true))
  win.on('leave-full-screen', () => win.webContents.send('window:fullscreen', false))
  win.on('maximize', () => win.webContents.send('window:maximized', true))
  win.on('unmaximize', () => win.webContents.send('window:maximized', false))
  win.on('focus', () => win.webContents.send('window:focus', true))
  win.on('blur', () => win.webContents.send('window:focus', false))
  win.on('app-command', (_e, cmd) => {
    if (cmd === 'browser-backward') win.webContents.send('shortcut', 'back')
    if (cmd === 'browser-forward') win.webContents.send('shortcut', 'forward')
  })
  win.on('close', () => {
    const normalOpen = BrowserWindow.getAllWindows().filter((w) => w.id !== id && !winMeta.get(w.id)?.incognito)
    if (!quitting && normalOpen.length > 0) {
      sessionByWin.delete(id)
      writeSession()
    }
  })
  win.on('closed', () => {
    winMeta.delete(id)
    const left = [...winMeta.values()]
    if (tor && !left.some((m) => m.tor)) {
      // Last Tor window: forget everything it did and stop tor.
      const ses = session.fromPartition(TOR_PARTITION)
      void ses.clearStorageData().catch(() => {})
      void ses.clearCache().catch(() => {})
      void stopTor()
    } else if (incognito && !tor && !left.some((m) => m.incognito && !m.tor)) {
      session.fromPartition(INCOGNITO_PARTITION).clearStorageData().catch(() => {})
    }
  })

  win.webContents.on('before-input-event', (event, input) => {
    const cmd = matchShortcut(input)
    if (cmd) {
      event.preventDefault()
      win.webContents.send('shortcut', cmd)
    }
  })

  const query = { incognito: incognito ? '1' : '0', tor: tor ? '1' : '0', platform: process.platform }
  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}?${new URLSearchParams(query)}`)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'), { query })
  }
  return win
}

function writeSession(): void {
  const windows = [...sessionByWin.values()].filter((w) => w.tabs.length > 0)
  stores.session.set({ windows })
}

function hostWindow(wc: WebContents): BrowserWindow | null {
  return BrowserWindow.fromWebContents(wc.hostWebContents ?? wc)
}

function openTab(host: WebContents | null | undefined, url: string, background = false): void {
  if (!host) return
  host.send('open-tab', { url, background })
}

// ---------------------------------------------------------------------------
// Page context menu
// ---------------------------------------------------------------------------
function buildContextMenu(wc: WebContents, p: Electron.ContextMenuParams): Menu {
  const host = wc.hostWebContents
  const t: MenuItemConstructorOptions[] = []
  const sep = (): void => {
    if (t.length && t[t.length - 1].type !== 'separator') t.push({ type: 'separator' })
  }

  if (p.isEditable && p.misspelledWord) {
    for (const s of p.dictionarySuggestions.slice(0, 5)) t.push({ label: s, click: () => wc.replaceMisspelling(s) })
    t.push({ label: 'Add to dictionary', click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) })
    sep()
  }

  const inTor = wc.session === session.fromPartition(TOR_PARTITION)
  if (p.linkURL) {
    const linkTab = [{ url: p.linkURL, title: '', pinned: false }]
    t.push({ label: 'Open link in new tab', click: () => openTab(host, p.linkURL, true) })
    if (inTor) {
      // From a Tor window, links only ever open in Tor.
      t.push({ label: 'Open link in new Tor window', click: () => createWindow({ tor: true, tabs: linkTab }) })
    } else {
      t.push(
        { label: 'Open link in new window', click: () => createWindow({ tabs: linkTab }) },
        { label: 'Open link in incognito window', click: () => createWindow({ incognito: true, tabs: linkTab }) },
        { label: 'Open link in Tor window', click: () => createWindow({ tor: true, tabs: linkTab }) },
        { label: 'Open link in ghost tab', click: () => host?.send('open-tab', { url: p.linkURL, background: false, ghost: true }) }
      )
    }
    t.push(
      { type: 'separator' },
      { label: 'Save link as…', click: () => wc.downloadURL(p.linkURL) },
      { label: 'Copy link address', click: () => clipboard.writeText(p.linkURL) }
    )
    if (p.linkText) t.push({ label: 'Copy link text', click: () => clipboard.writeText(p.linkText) })
    sep()
  }

  if (p.mediaType === 'image' && p.srcURL) {
    t.push(
      { label: 'Open image in new tab', click: () => openTab(host, p.srcURL, true) },
      { label: 'Save image as…', click: () => wc.downloadURL(p.srcURL) },
      { label: 'Copy image', click: () => wc.copyImageAt(p.x, p.y) },
      { label: 'Copy image address', click: () => clipboard.writeText(p.srcURL) },
      { label: 'Search image with Google Lens', click: () => openTab(host, `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(p.srcURL)}`) }
    )
    sep()
  }

  if (p.mediaType === 'video' || p.mediaType === 'audio') {
    const playing = !(p.mediaFlags.isPaused)
    t.push(
      { label: playing ? 'Pause' : 'Play', click: () => wc.executeJavaScript(`(()=>{const m=document.elementFromPoint(${p.x},${p.y});if(m&&m.paused!==undefined){m.paused?m.play():m.pause()}})()`) },
      { label: p.mediaFlags.isMuted ? 'Unmute' : 'Mute', click: () => wc.executeJavaScript(`(()=>{const m=document.elementFromPoint(${p.x},${p.y});if(m&&m.muted!==undefined)m.muted=!m.muted})()`) },
      { label: 'Loop', type: 'checkbox', checked: p.mediaFlags.isLooping, click: () => wc.executeJavaScript(`(()=>{const m=document.elementFromPoint(${p.x},${p.y});if(m)m.loop=!m.loop})()`) }
    )
    if (p.mediaType === 'video') {
      t.push({ label: 'Picture in picture', click: () => wc.executeJavaScript(`(()=>{const v=document.elementFromPoint(${p.x},${p.y});if(v&&v.requestPictureInPicture)v.requestPictureInPicture()})()`, true) })
    }
    if (p.srcURL && !p.srcURL.startsWith('blob:')) t.push({ label: `Save ${p.mediaType} as…`, click: () => wc.downloadURL(p.srcURL) })
    sep()
  }

  if (p.isEditable) {
    t.push(
      { role: 'undo', enabled: p.editFlags.canUndo },
      { role: 'redo', enabled: p.editFlags.canRedo },
      { type: 'separator' },
      { role: 'cut', enabled: p.editFlags.canCut },
      { role: 'copy', enabled: p.editFlags.canCopy },
      { role: 'paste', enabled: p.editFlags.canPaste },
      { role: 'pasteAndMatchStyle', label: 'Paste as plain text', enabled: p.editFlags.canPaste },
      { role: 'selectAll' }
    )
    sep()
  } else if (p.selectionText.trim()) {
    const text = p.selectionText.trim()
    const short = text.length > 24 ? text.slice(0, 24) + '…' : text
    const engineName = customEngine(stores.settings.data.searchEngine)?.name ?? { google: 'Google', bing: 'Bing', duckduckgo: 'DuckDuckGo', brave: 'Brave' }[stores.settings.data.searchEngine as BuiltinEngine] ?? 'Google'
    t.push({ role: 'copy' }, { label: `Search ${engineName} for “${short}”`, click: () => openTab(host, searchUrl(text)) })
    if (/^\S+\.\S{2,}$/.test(text)) t.push({ label: `Go to ${short}`, click: () => openTab(host, text.startsWith('http') ? text : 'https://' + text) })
    t.push({ label: 'Translate selection', click: () => openTab(host, `https://translate.google.com/?sl=auto&tl=en&text=${encodeURIComponent(text)}`) })
    sep()
  }

  if (!p.linkURL && !p.isEditable && !p.selectionText.trim() && p.mediaType === 'none') {
    t.push(
      { label: 'Back', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
      { label: 'Forward', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
      { label: 'Reload', click: () => wc.reload() },
      { type: 'separator' },
      { label: 'Save page as…', click: () => savePage(wc) },
      { label: 'Print…', click: () => wc.print() },
      { label: 'Take screenshot', click: () => screenshot(wc.id) },
      { label: 'Translate to English', click: () => openTab(host, `https://translate.google.com/translate?sl=auto&tl=en&u=${encodeURIComponent(wc.getURL())}`) },
      { type: 'separator' },
      { label: 'View page source', click: () => openTab(host, 'view-source:' + wc.getURL()) }
    )
  }
  sep()
  t.push({ label: 'Inspect', click: () => wc.inspectElement(p.x, p.y) })
  return Menu.buildFromTemplate(t)
}

async function savePage(wc: WebContents): Promise<void> {
  const win = hostWindow(wc)
  const name = (wc.getTitle() || 'page').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 100)
  const opts = { defaultPath: join(app.getPath('downloads'), `${name}.html`), filters: [{ name: 'Web page, complete', extensions: ['html'] }] }
  const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
  if (!r.canceled && r.filePath) await wc.savePage(r.filePath, 'HTMLComplete').catch(() => {})
}

async function screenshot(wcId: number): Promise<string | null> {
  const wc = webContents.fromId(wcId)
  if (!wc) return null
  const image = await wc.capturePage()
  clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(image.toPNG())], { type: 'image/png' }) })]).catch(() => {})
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const file = join(app.getPath('pictures'), `Q-metiooma Browser Screenshot ${stamp}.png`)
  fs.writeFileSync(file, image.toPNG())
  return file
}

// ---------------------------------------------------------------------------
// Web page (webview) wiring
// ---------------------------------------------------------------------------
app.on('web-contents-created', (_e, contents) => {
  // Lock down webviews created by the UI.
  contents.on('will-attach-webview', (_ev, prefs, params) => {
    delete prefs.preload
    prefs.nodeIntegration = false
    prefs.nodeIntegrationInSubFrames = false
    prefs.contextIsolation = true
    prefs.sandbox = true
    // A window's pages always use that window's partition, whatever the UI asked for.
    const host = BrowserWindow.fromWebContents(contents)
    const meta = host ? winMeta.get(host.id) : undefined
    if (!meta?.tor && GHOST_RE.test(params.partition)) {
      // A ghost tab: allowed in normal and Incognito windows, never in Tor windows.
      ghostPartitions.add(params.partition)
      ghostSessions.add(session.fromPartition(params.partition))
      return
    }
    params.partition = meta?.tor ? TOR_PARTITION : meta?.incognito ? INCOGNITO_PARTITION : NORMAL_PARTITION
  })

  if (contents.getType() !== 'webview') return
  const torTab = contents.session === session.fromPartition(TOR_PARTITION)
  guardHttps(contents, torTab)
  if (torTab) {
    // WebRTC may only use the proxy; tor carries no UDP, so peer connections cannot reveal your IP.
    contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
  } else {
    configureSession(contents.session, contents.session === session.fromPartition(INCOGNITO_PARTITION) || ghostSessions.has(contents.session))
    // .onion names never leave a normal window (Chromium also refuses to resolve them).
    const guardOnion = (e: Electron.Event, url: string): void => {
      if (!isOnionHost(hostOfUrl(url))) return
      e.preventDefault()
      contents.hostWebContents?.send('tor:onion-blocked', { url })
    }
    contents.on('will-navigate', guardOnion)
    contents.on('will-redirect', guardOnion)
  }

  contents.setWindowOpenHandler(({ url, disposition, features }) => {
    // Real popups (OAuth/sign-in windows) keep their opener; everything else becomes a tab.
    // Tor windows never open extra native windows: everything stays a Tor tab.
    if (disposition === 'new-window' && features && !torTab) {
      if (popupsBlockedOn(contents.getURL())) {
        contents.hostWebContents?.send('shields:popup-blocked', { webContentsId: contents.id, url })
        return { action: 'deny' }
      }
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true, icon: iconPath() }
      }
    }
    openTab(contents.hostWebContents, url, disposition === 'background-tab')
    return { action: 'deny' }
  })

  contents.on('did-create-window', (child) => {
    child.webContents.setUserAgent(cleanUserAgent(child.webContents.getUserAgent()))
  })

  contents.on('before-input-event', (event, input) => {
    const cmd = matchShortcut(input)
    if (cmd) {
      event.preventDefault()
      contents.hostWebContents?.send('shortcut', cmd)
    }
  })

  contents.on('context-menu', (_ev, params) => {
    const win = hostWindow(contents)
    buildContextMenu(contents, params).popup(win ? { window: win } : undefined)
  })

  contents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) {
      resetBlockedCount(contents.id)
      resetTabNetwork(contents.id)
    }
  })
})

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------
function broadcastSettings(): void {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('settings:changed', stores.settings.data)
}

function applyTheme(): void {
  nativeTheme.themeSource = stores.settings.data.theme
}

function updateTitleBars(): void {
  if (isMac) return
  for (const w of BrowserWindow.getAllWindows()) {
    const meta = winMeta.get(w.id)
    if (!meta) continue
    const c = themeColors(meta.incognito, meta.tor)
    try {
      w.setTitleBarOverlay({ color: c.frame, symbolColor: c.symbol, height: 42 })
      w.setBackgroundColor(c.frame)
    } catch {
      /* window without overlay */
    }
  }
}

/**
 * Everything the browser keeps about you, in one readable file. No cookies or
 * site storage (those belong to the sites), and nothing from private windows.
 */
function exportData(): Record<string, unknown> {
  const expiry = stores.permissionExpiry.data
  return {
    format: 'q-metiooma-export',
    formatVersion: 1,
    app: { name: 'Q-metiooma Browser', version: app.getVersion() },
    exported: new Date().toISOString(),
    settings: stores.settings.data,
    bookmarks: stores.bookmarks.data,
    history: stores.history.data,
    workspacesAndTabs: stores.session.data,
    siteShields: stores.shields.data,
    sitePermissions: Object.entries(stores.permissions.data).map(([k, allow]) => {
      const i = k.lastIndexOf('|')
      return { origin: k.slice(0, i), permission: k.slice(i + 1), allow, expires: expiry[k] ? new Date(expiry[k]).toISOString() : null }
    })
  }
}

/** The Netscape bookmark file every browser imports. */
function bookmarksHtml(list: Bookmark[]): string {
  const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const items = list
    .filter((b) => /^(https?|file|ftp):/i.test(b.url))
    .map((b) => `    <DT><A HREF="${esc(b.url)}" ADD_DATE="${Math.floor((b.created || Date.now()) / 1000)}">${esc(b.title || b.url)}</A>`)
  return [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
    '    <DT><H3>Q-metiooma Browser</H3>',
    '    <DL><p>',
    ...items.map((x) => '    ' + x),
    '    </DL><p>',
    '</DL><p>',
    ''
  ].join('\n')
}

async function destroyGhost(name: string): Promise<void> {
  const ses = session.fromPartition(name)
  ghostPartitions.delete(name)
  await Promise.all([ses.clearStorageData(), ses.clearCache(), ses.clearAuthCache(), ses.clearHostResolverCache()]).catch(() => {})
  await ses.closeAllConnections().catch(() => {})
}

/**
 * Panic Mode: one press, then whatever the user enabled in Settings, in this
 * order. Nothing asks for confirmation; the summary goes to the windows left.
 */
async function runPanic(): Promise<string[]> {
  const s = stores.settings.data
  const done: string[] = []
  if (s.panicClosePrivate) {
    const priv = BrowserWindow.getAllWindows().filter((w) => winMeta.get(w.id)?.incognito)
    for (const w of priv) w.destroy()
    await session.fromPartition(INCOGNITO_PARTITION).clearStorageData().catch(() => {})
    await session.fromPartition(TOR_PARTITION).clearStorageData().catch(() => {})
    await session.fromPartition(TOR_PARTITION).clearCache().catch(() => {})
    if (priv.length) done.push(`closed ${priv.length} private ${priv.length === 1 ? 'window' : 'windows'}`)
  }
  if (s.panicCloseGhost) {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('panic:ghost')
    const names = [...ghostPartitions]
    await Promise.all(names.map(destroyGhost))
    if (names.length) done.push(`destroyed ${names.length} ghost ${names.length === 1 ? 'tab' : 'tabs'}`)
  }
  if (s.panicRevokeTemporary) {
    const n = revokeTemporary()
    if (n) done.push(`ended ${n} temporary ${n === 1 ? 'permission' : 'permissions'}`)
  }
  if (s.panicStopTor && getTorStatus().state !== 'off') {
    await stopTor()
    done.push('disconnected Tor')
  }
  if (s.panicClearCache) {
    await session.fromPartition(NORMAL_PARTITION).clearCache().catch(() => {})
    done.push('cleared the cache')
  }
  if (s.panicMuteAll) {
    for (const wc of webContents.getAllWebContents()) if (wc.getType() === 'webview' && !wc.isDestroyed()) wc.setAudioMuted(true)
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('panic:muted')
    done.push('muted every tab')
  }
  if (s.panicQuit) {
    flushAll()
    setTimeout(() => app.quit(), 50)
    return done
  }
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('panic:done', done)
  return done
}

function senderMeta(wc: WebContents): WinMeta | undefined {
  const win = BrowserWindow.fromWebContents(wc)
  return win ? winMeta.get(win.id) : undefined
}

function registerIpc(): void {
  ipcMain.handle('app:init', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const meta = win ? winMeta.get(win.id) : undefined
    const startTabs = meta?.startTabs ?? []
    const startWorkspaces = meta?.startWorkspaces ?? []
    if (meta) {
      meta.startTabs = []
      meta.startWorkspaces = []
    }
    return {
      incognito: !!meta?.incognito,
      tor: !!meta?.tor,
      torStatus: getTorStatus(),
      portable: portableDataDir(),
      platform: process.platform,
      version: app.getVersion(),
      chrome: process.versions.chrome,
      electron: process.versions.electron,
      settings: stores.settings.data,
      bookmarks: stores.bookmarks.data,
      downloads: listDownloads(),
      startTabs,
      startActive: meta?.startActive ?? 0,
      startWorkspaces,
      startCurrent: meta?.startCurrent ?? '',
      shields: stores.shields.data,
      partition: meta?.tor ? TOR_PARTITION : meta?.incognito ? INCOGNITO_PARTITION : NORMAL_PARTITION,
      maximized: win?.isMaximized() ?? false,
      fullscreen: win?.isFullScreen() ?? false
    }
  })

  ipcMain.handle('settings:set', (_e, patch: Partial<Settings>) => {
    const prev = stores.settings.data
    if (patch.torBridges !== undefined && !['none', 'obfs4', 'snowflake', 'meek', 'custom'].includes(patch.torBridges)) delete patch.torBridges
    if (patch.dohMode !== undefined && !['system', 'automatic', 'secure'].includes(patch.dohMode)) delete patch.dohMode
    if (patch.dohProvider !== undefined && !['cloudflare', 'google', 'quad9', 'custom'].includes(patch.dohProvider)) delete patch.dohProvider
    if (patch.dohCustom !== undefined && patch.dohCustom !== '' && !validDohTemplate(patch.dohCustom)) delete patch.dohCustom
    if (patch.customEngines !== undefined) patch.customEngines = cleanEngines(patch.customEngines)
    const engineList = patch.customEngines ?? prev.customEngines
    if (patch.searchEngine !== undefined && !isEngine(patch.searchEngine, engineList)) delete patch.searchEngine
    stores.settings.set({ ...prev, ...patch })
    // A removed custom engine can't stay the default.
    if (!isEngine(stores.settings.data.searchEngine, stores.settings.data.customEngines)) stores.settings.set({ ...stores.settings.data, searchEngine: 'google' })
    if ('dohMode' in patch || 'dohProvider' in patch || 'dohCustom' in patch) applyDoh()
    if ('adblock' in patch) setAdblockEnabled(!!patch.adblock)
    if ('theme' in patch) applyTheme()
    broadcastSettings()
    return stores.settings.data
  })

  ipcMain.handle('bookmarks:toggle', (_e, b: { url: string; title: string; favicon?: string }) => {
    const list = stores.bookmarks.data
    const i = list.findIndex((x) => x.url === b.url)
    if (i >= 0) list.splice(i, 1)
    else list.push({ id: Math.random().toString(36).slice(2), url: b.url, title: b.title || b.url, favicon: b.favicon, created: Date.now() })
    stores.bookmarks.set([...list])
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('bookmarks:changed', stores.bookmarks.data)
    return stores.bookmarks.data
  })

  ipcMain.handle('bookmarks:update', (_e, list: Bookmark[]) => {
    stores.bookmarks.set(list)
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('bookmarks:changed', stores.bookmarks.data)
    return stores.bookmarks.data
  })

  ipcMain.handle('history:add', (_e, h: { url: string; title: string; favicon?: string }) => {
    if (!/^https?:/i.test(h.url)) return
    const list = stores.history.data
    const i = list.findIndex((x) => x.url === h.url)
    if (i >= 0) {
      const item = list.splice(i, 1)[0]
      item.visits++
      item.lastVisit = Date.now()
      if (h.title) item.title = h.title
      if (h.favicon) item.favicon = h.favicon
      list.unshift(item)
    } else {
      list.unshift({ url: h.url, title: h.title || h.url, favicon: h.favicon, visits: 1, lastVisit: Date.now() })
    }
    if (list.length > 20000) list.length = 20000
    stores.history.save()
  })

  ipcMain.handle('history:update', (_e, h: { url: string; title?: string; favicon?: string }) => {
    const item = stores.history.data.find((x) => x.url === h.url)
    if (!item) return
    if (h.title) item.title = h.title
    if (h.favicon) item.favicon = h.favicon
    stores.history.save()
  })

  ipcMain.handle('history:list', (_e, q: string = '', limit = 300) => {
    const s = q.trim().toLowerCase()
    const list = stores.history.data
    const res = s ? list.filter((h) => h.url.toLowerCase().includes(s) || h.title.toLowerCase().includes(s)) : list
    return res.slice(0, limit)
  })

  ipcMain.handle('history:top', () => {
    const now = Date.now()
    return [...stores.history.data]
      .filter((h) => !/[?&](q|query|search)=/i.test(h.url))
      .map((h) => ({ ...h, score: h.visits / (1 + (now - h.lastVisit) / 864e5 / 7) }))
      .sort((a, b) => b.score - a.score)
      .reduce<typeof stores.history.data>((acc, h) => {
        try {
          const host = new URL(h.url).hostname
          if (!acc.some((x) => new URL(x.url).hostname === host)) acc.push(h)
        } catch {
          /* ignore */
        }
        return acc
      }, [])
      .slice(0, 10)
  })

  ipcMain.handle('history:remove', (_e, url: string) => {
    stores.history.set(stores.history.data.filter((h) => h.url !== url))
  })

  ipcMain.handle('history:clear', () => stores.history.set([]))

  ipcMain.handle('data:clear', async (_e, what: { history?: boolean; cookies?: boolean; cache?: boolean }) => {
    const ses = session.fromPartition(NORMAL_PARTITION)
    if (what.history) stores.history.set([])
    if (what.cookies) await ses.clearStorageData()
    if (what.cache) await ses.clearCache()
    return true
  })

  ipcMain.handle('session:save', (e, data: WindowSession) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win || winMeta.get(win.id)?.incognito) return
    sessionByWin.set(win.id, data)
    writeSession()
  })

  // Q-Guard dashboard: memory per tab, network totals, permission count. Only
  // normal-window tabs are listed, so private windows stay private.
  ipcMain.handle('dashboard:data', () => {
    const metrics = app.getAppMetrics()
    const mem = new Map(metrics.map((m) => [m.pid, m.memory.workingSetSize]))
    const normal = session.fromPartition(NORMAL_PARTITION)
    const tabs = webContents
      .getAllWebContents()
      .filter((wc) => !wc.isDestroyed() && wc.getType() === 'webview' && wc.session === normal)
      .map((wc) => {
        const pid = wc.getOSProcessId()
        return { id: wc.id, title: wc.getTitle(), url: wc.getURL(), pid, memKB: mem.get(pid) ?? 0 }
      })
    const net = networkTotals()
    return {
      tabs,
      totalMemKB: metrics.reduce((a, m) => a + m.memory.workingSetSize, 0),
      processes: metrics.length,
      network: net,
      blocked: net.reduce((a, n) => a + n.blocked, 0),
      requests: net.reduce((a, n) => a + n.requests, 0),
      bytes: net.reduce((a, n) => a + n.bytes, 0),
      permissions: guardEntries()
    }
  })

  // Q-Ghost: closing a ghost tab erases everything its partition stored.
  ipcMain.handle('ghost:destroy', async (_e, name: string) => {
    if (typeof name !== 'string' || !GHOST_RE.test(name)) return false
    await destroyGhost(name)
    return true
  })

  ipcMain.handle('panic:run', () => runPanic())

  ipcMain.handle('import:sources', () => detectSources())

  ipcMain.handle('import:run', (_e, id: string, what: { bookmarks: boolean; history: boolean }) => {
    try {
      const got = readSource(id, { bookmarks: !!what?.bookmarks, history: !!what?.history })
      const b = mergeBookmarks(stores.bookmarks.data, got.bookmarks)
      if (b.added) {
        stores.bookmarks.set(b.list)
        for (const w of BrowserWindow.getAllWindows()) w.webContents.send('bookmarks:changed', stores.bookmarks.data)
      }
      const h = mergeHistory(stores.history.data, got.history, 20000)
      if (got.history.length) stores.history.set(h.list)
      return { ok: true, bookmarks: b.added, history: h.added }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('suggest', async (ev, q: string) => {
    if (!stores.settings.data.suggestions || !q.trim()) return []
    // Suggestions would send what you type in a Tor window to a search engine outside Tor.
    if (senderMeta(ev.sender)?.tor) return []
    // Custom engines get no suggestions: what you type stays on this computer until you press Enter.
    if (customEngine(stores.settings.data.searchEngine)) return []
    const e = engines[stores.settings.data.searchEngine as BuiltinEngine] ?? engines.google
    try {
      const res = await net.fetch(e.suggest.replace('%s', encodeURIComponent(q)), { headers: { Accept: 'application/json' } })
      const json = await res.json()
      if (Array.isArray(json) && Array.isArray(json[1])) return json[1].slice(0, 6).map(String)
      if (Array.isArray(json)) return json.slice(0, 6).map((x: { phrase?: string }) => x.phrase ?? String(x))
    } catch {
      /* offline */
    }
    return []
  })

  ipcMain.handle('window:new', (_e, opts: { incognito?: boolean; tor?: boolean; url?: string }) => {
    createWindow({ incognito: opts?.incognito, tor: opts?.tor, tabs: opts?.url ? [{ url: opts.url, title: '', pinned: false }] : [] })
  })

  // Tor
  ipcMain.handle('tor:status', () => getTorStatus())
  ipcMain.handle('tor:start', () => startTor())
  ipcMain.handle('tor:stop', () => stopTor())
  ipcMain.handle('tor:restart', () => restartTor())
  ipcMain.handle('tor:logs', () => getTorLogs())
  ipcMain.handle('tor:circuits', () => torCircuits().catch(() => []))
  ipcMain.handle('tor:check', () => checkTorConnection())
  ipcMain.handle('tor:validate-bridges', (_e, text: string) => parseBridgeLines(text).error)
  ipcMain.handle('tor:new-identity', async () => {
    const r = await newIdentity()
    if (r.ok) {
      for (const w of BrowserWindow.getAllWindows()) if (winMeta.get(w.id)?.tor) w.webContents.send('tor:new-identity')
    }
    return r
  })

  ipcMain.handle('window:action', (e, action: string) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win) return
    if (action === 'close') win.close()
    if (action === 'minimize') win.minimize()
    if (action === 'maximize') (win.isMaximized() ? win.unmaximize() : win.maximize())
    if (action === 'fullscreen') win.setFullScreen(!win.isFullScreen())
    if (action === 'quit') app.quit()
  })

  ipcMain.handle('downloads:action', (_e, id: number, action: string) => downloadAction(id, action))

  ipcMain.handle('tab:screenshot', (_e, wcId: number) => screenshot(wcId))
  ipcMain.handle('tab:devtools', (_e, wcId: number) => {
    const wc = webContents.fromId(wcId)
    if (!wc) return
    if (wc.isDevToolsOpened()) wc.closeDevTools()
    else wc.openDevTools({ mode: 'right' })
  })
  ipcMain.handle('tab:print', (_e, wcId: number) => webContents.fromId(wcId)?.print())
  ipcMain.handle('tab:save', (_e, wcId: number) => {
    const wc = webContents.fromId(wcId)
    if (wc) return savePage(wc)
  })
  ipcMain.handle('tab:pdf', async (e, wcId: number) => {
    const wc = webContents.fromId(wcId)
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!wc || !win) return
    const name = (wc.getTitle() || 'page').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 100)
    const r = await dialog.showSaveDialog(win, { defaultPath: join(app.getPath('downloads'), `${name}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] })
    if (r.canceled || !r.filePath) return
    fs.writeFileSync(r.filePath, await wc.printToPDF({ printBackground: true }))
    shell.showItemInFolder(r.filePath)
  })
  ipcMain.handle('shell:open', (_e, p: string) => shell.openPath(p))
  ipcMain.handle('shell:show', (_e, p: string) => shell.showItemInFolder(p))
  ipcMain.handle('data:export', async (e, what: 'all' | 'bookmarks-html') => {
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win) return null
    const day = new Date().toISOString().slice(0, 10)
    const html = what === 'bookmarks-html'
    // Test hook: QOU_TEST_SAVE_DIR saves there without showing the dialog.
    const testDir = process.env.QOU_TEST_SAVE_DIR
    const r = testDir
      ? { canceled: false, filePath: join(testDir, html ? 'bookmarks.html' : 'export.json') }
      : await dialog.showSaveDialog(win, {
          defaultPath: join(app.getPath('downloads'), html ? `Q-metiooma bookmarks ${day}.html` : `Q-metiooma export ${day}.json`),
          filters: html ? [{ name: 'Bookmarks (HTML)', extensions: ['html'] }] : [{ name: 'JSON', extensions: ['json'] }]
        })
    if (r.canceled || !r.filePath) return null
    fs.writeFileSync(r.filePath, html ? bookmarksHtml(stores.bookmarks.data) : JSON.stringify(exportData(), null, 2), 'utf8')
    if (!testDir) shell.showItemInFolder(r.filePath)
    return r.filePath
  })

  ipcMain.handle('app:set-default', () => {
    // A portable copy never registers itself with the system.
    if (portableDataDir()) return false
    app.setAsDefaultProtocolClient('http')
    app.setAsDefaultProtocolClient('https')
    return app.isDefaultProtocolClient('https')
  })
  ipcMain.handle('app:is-default', () => app.isDefaultProtocolClient('https'))
  ipcMain.handle('app:show-menu', (e, items: { id: string; label: string; enabled?: boolean; checked?: boolean; type?: 'separator' }[], x: number, y: number) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    return new Promise<string | null>((resolve) => {
      let picked: string | null = null
      const menu = Menu.buildFromTemplate(
        items.map((i) =>
          i.type === 'separator'
            ? { type: 'separator' as const }
            : {
                label: i.label,
                enabled: i.enabled !== false,
                type: i.checked !== undefined ? ('checkbox' as const) : ('normal' as const),
                checked: i.checked,
                click: () => (picked = i.id)
              }
        )
      )
      menu.popup({ window: win ?? undefined, x: Math.round(x), y: Math.round(y), callback: () => setTimeout(() => resolve(picked), 0) })
    })
  })
}

// ---------------------------------------------------------------------------
// App menu (needed on macOS for copy/paste and Cmd+Q)
// ---------------------------------------------------------------------------
function buildAppMenu(): void {
  if (!isMac) {
    Menu.setApplicationMenu(null)
    return
  }
  const send = (cmd: string) => () => BrowserWindow.getFocusedWindow()?.webContents.send('shortcut', cmd)
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      {
        label: 'File',
        submenu: [
          { label: 'New Tab', click: send('new-tab') },
          { label: 'New Window', click: () => createWindow() },
          { label: 'New Incognito Window', click: () => createWindow({ incognito: true }) },
          { label: 'New Tor Window', click: () => createWindow({ tor: true }) },
          { type: 'separator' },
          { role: 'close' }
        ]
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [{ label: 'Command Palette', click: send('palette') }, { role: 'togglefullscreen' }]
      },
      { label: 'History', submenu: [{ label: 'Show All History', click: send('history') }] },
      { label: 'Bookmarks', submenu: [{ label: 'Bookmark Manager', click: send('bookmarks') }] },
      { role: 'windowMenu' }
    ])
  )
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
function urlFromArgv(argv: string[]): string | null {
  const found = argv.slice(1).find((a) => /^(https?|file):/i.test(a) || /\.(html?|pdf|svg)$/i.test(a))
  if (!found) return null
  return /^[a-z]+:/i.test(found) && !/^[a-z]:\\/i.test(found) ? found : 'file:///' + found.replace(/\\/g, '/')
}

function openUrlFromOs(url: string): void {
  const win = BrowserWindow.getAllWindows().find((w) => !winMeta.get(w.id)?.incognito)
  if (win) {
    if (win.isMinimized()) win.restore()
    win.focus()
    win.webContents.send('open-tab', { url, background: false })
  } else {
    createWindow({ tabs: [{ url, title: '', pinned: false }] })
  }
}

app.on('second-instance', (_e, argv) => {
  const url = urlFromArgv(argv)
  if (url) openUrlFromOs(url)
  else createWindow()
})

app.on('open-url', (e, url) => {
  e.preventDefault()
  if (app.isReady()) openUrlFromOs(url)
  else app.once('ready', () => openUrlFromOs(url))
})

app.whenReady().then(() => {
  app.userAgentFallback = cleanUserAgent(app.userAgentFallback)
  applyTheme()
  applyDoh()
  registerIpc()
  registerShieldsIpc({ normal: NORMAL_PARTITION, incognito: INCOGNITO_PARTITION })
  registerGuardIpc()
  registerNetprefsIpc()
  registerNetworkIpc()
  buildAppMenu()
  setAdblockEnabled(stores.settings.data.adblock)
  configureSession(session.fromPartition(NORMAL_PARTITION), false)
  configureSession(session.fromPartition(INCOGNITO_PARTITION), true)
  const torSession = session.fromPartition(TOR_PARTITION)
  configureTorSession(torSession, cleanUserAgent(torSession.getUserAgent()))
  setupDownloads(torSession)
  configureTorUiSession(session.fromPartition(TOR_UI_PARTITION), process.env['ELECTRON_RENDERER_URL'] ? new URL(process.env['ELECTRON_RENDERER_URL']).origin : null)
  initTor({ wanted: () => [...winMeta.values()].some((m) => m.tor) })
  onTorStatus((s) => {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('tor:status', s)
  })
  // Dev/CI: QOU_TOR_SELFTEST=results.json runs the Tor self-test against the real network, then quits.
  if (process.env.QOU_TOR_SELFTEST) {
    void import('./torSelftest').then((m) => m.runTorSelftest(process.env.QOU_TOR_SELFTEST!))
    return
  }
  if (isMac && iconPath()) app.dock?.setIcon(nativeImage.createFromPath(iconPath()!))

  nativeTheme.on('updated', updateTitleBars)

  const argUrl = urlFromArgv(process.argv)
  const saved = stores.session.data.windows
  if (stores.settings.data.startup === 'restore' && saved.length) {
    saved.forEach((w, i) => {
      const tabs = [...w.tabs]
      if (i === 0 && argUrl) tabs.push({ url: argUrl, title: '', pinned: false })
      createWindow({ tabs, active: i === 0 && argUrl ? tabs.length - 1 : w.active, workspaces: w.workspaces, current: w.current })
    })
  } else {
    createWindow({ tabs: argUrl ? [{ url: argUrl, title: '', pinned: false }] : [] })
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  quitting = true
  flushAll()
  killTorNow()
})

app.on('window-all-closed', () => {
  if (process.env.QOU_TOR_SELFTEST) return
  flushAll()
  killTorNow()
  if (!isMac) app.quit()
})
