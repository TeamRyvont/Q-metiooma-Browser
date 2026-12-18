import { upgradable } from './netprefs'
import { app, session, Session } from 'electron'
import { spawn, ChildProcess } from 'child_process'
import net from 'net'
import fs from 'fs'
import { join, sep } from 'path'
import { stores, Settings } from './store'
import { isOnionHost, isValidOnionHost } from './onion'

/**
 * Tor integration: runs the bundled tor binary as a child process, talks to
 * it over its ControlPort, and routes the Tor partition through its SOCKS
 * port.
 *
 * Safety model, in short:
 * - The Tor partition is never given a direct route. Until tor has finished
 *   bootstrapping, and whenever it stops or crashes, its proxy is pointed at a
 *   port where nothing listens AND a request filter cancels every network
 *   request (kill switch). There is no "DIRECT" fallback in the proxy rules.
 * - Chromium's socks5:// proxy sends host names to the proxy, so DNS for Tor
 *   tabs is resolved by tor, not by the operating system.
 * - The ControlPort listens on 127.0.0.1 only, on a random port, and needs the
 *   cookie in the profile folder. Nothing about it is exposed to web pages.
 * - tor exits when the browser does: it owns the control connection
 *   (TAKEOWNERSHIP) and watches the browser's process id.
 */

export const TOR_PARTITION = 'qou-tor'
export const TOR_UI_PARTITION = 'qou-tor-ui'
/** Port 9 (discard) has no listener on a normal machine; pointing the proxy here fails closed. */
const DEAD_PROXY = 'socks5://127.0.0.1:9'
const NEWNYM_COOLDOWN = 10_000

export type TorState = 'off' | 'starting' | 'bootstrapping' | 'ready' | 'stopping' | 'error'
export type BridgeMode = Settings['torBridges']

export interface TorStatus {
  state: TorState
  progress: number
  summary: string
  /** Last error or bootstrap warning, in tor's words where possible. */
  error: string
  version: string
  socks: string
  bridges: BridgeMode
  /** True while Tor tabs cannot reach the network at all. */
  killSwitch: boolean
  /** False when tor reports it cannot build circuits (e.g. network down). */
  circuits: boolean
  available: boolean
  restarts: number
  lastIdentity: number
}

export interface TorLog {
  t: number
  level: string
  msg: string
}

export interface RelayInfo {
  fingerprint: string
  nickname: string
  ip: string
  country: string
  bridge: boolean
}

export interface CircuitInfo {
  id: string
  purpose: string
  built: number
  relays: RelayInfo[]
  targets: string[]
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const status: TorStatus = {
  state: 'off',
  progress: 0,
  summary: '',
  error: '',
  version: '',
  socks: '',
  bridges: 'none',
  killSwitch: true,
  circuits: false,
  available: false,
  restarts: 0,
  lastIdentity: 0
}
const logs: TorLog[] = []
const listeners = new Set<(s: TorStatus) => void>()
let proc: ChildProcess | null = null
let control: TorControl | null = null
let socksPort = 0
let proxyLive = false
let stopping = false
let restartTimer: NodeJS.Timeout | null = null
let crashStreak = 0
let wanted: () => boolean = () => false
let blockedWhileDown = 0
const relayCache = new Map<string, RelayInfo>()

function emit(): void {
  status.killSwitch = !proxyLive
  const snap = { ...status }
  for (const l of listeners) l(snap)
}

function log(level: string, msg: string): void {
  logs.push({ t: Date.now(), level, msg })
  if (logs.length > 500) logs.splice(0, logs.length - 500)
}

export function onTorStatus(cb: (s: TorStatus) => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function getTorStatus(): TorStatus {
  status.killSwitch = !proxyLive
  return { ...status }
}

export function getTorLogs(): TorLog[] {
  return logs.slice()
}

export function isTorProxyLive(): boolean {
  return proxyLive
}

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------
function torPaths(): { base: string; torDir: string; exe: string; geoip: string; geoip6: string; ptConfig: string } {
  const plat = process.platform
  // Windows on ARM runs the x64 build under emulation; there is no native one.
  const arch = plat === 'win32' ? 'x64' : process.arch
  const base = app.isPackaged ? join(process.resourcesPath, 'tor') : join(app.getAppPath(), 'resources', 'tor', `${plat}-${arch}`)
  const torDir = join(base, 'tor')
  return {
    base,
    torDir,
    exe: join(torDir, plat === 'win32' ? 'tor.exe' : 'tor'),
    geoip: join(base, 'data', 'geoip'),
    geoip6: join(base, 'data', 'geoip6'),
    ptConfig: join(torDir, 'pluggable_transports', 'pt_config.json')
  }
}

function dataDir(): string {
  return join(app.getPath('userData'), 'tor')
}

export function torAvailable(): boolean {
  return fs.existsSync(torPaths().exe)
}

// ---------------------------------------------------------------------------
// Bridges
// ---------------------------------------------------------------------------
interface PtConfig {
  pluggableTransports: Record<string, string>
  bridges: Record<string, string[]>
}

function readPtConfig(): PtConfig | null {
  try {
    return JSON.parse(fs.readFileSync(torPaths().ptConfig, 'utf8'))
  } catch {
    return null
  }
}

/** Splits and checks user-supplied bridge lines. Each must be one printable line. */
export function parseBridgeLines(text: string): { lines: string[]; error: string } {
  const lines = String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^bridge\s+/i, ''))
    .filter((l) => l && !l.startsWith('#'))
  if (lines.length > 50) return { lines: [], error: 'Too many bridge lines (50 at most).' }
  for (const l of lines) {
    if (l.length > 2000 || !/^[\x20-\x7e]+$/.test(l)) return { lines: [], error: 'Bridge lines may only contain printable ASCII characters.' }
    // transport (optional), then an address:port.
    if (!/^([a-z0-9_]+\s+)?(\[[0-9a-f:]+\]|[0-9a-z.-]+):\d{1,5}(\s|$)/i.test(l)) return { lines: [], error: `Not a bridge line: ${l.slice(0, 60)}` }
  }
  return { lines, error: '' }
}

function bridgeTorrc(mode: BridgeMode, custom: string): string {
  if (mode === 'none') return ''
  const pt = readPtConfig()
  if (!pt) throw new Error('Pluggable transport configuration is missing from the Tor bundle.')
  const ptPath = 'pluggable_transports' + sep
  const plugins = Object.values(pt.pluggableTransports).map((l) => l.replace('${pt_path}', ptPath))
  let bridges: string[]
  if (mode === 'custom') {
    const parsed = parseBridgeLines(custom)
    if (parsed.error) throw new Error(parsed.error)
    if (!parsed.lines.length) throw new Error('Add at least one bridge line, or choose a built-in bridge type.')
    bridges = parsed.lines
  } else {
    bridges = pt.bridges[mode] ?? []
    if (!bridges.length) throw new Error(`This Tor bundle has no built-in ${mode} bridges.`)
  }
  return ['UseBridges 1', ...plugins, ...bridges.map((b) => `Bridge ${b}`)].join('\n') + '\n'
}

// ---------------------------------------------------------------------------
// Control protocol client (control-spec.txt)
// ---------------------------------------------------------------------------
interface Reply {
  code: string
  lines: string[]
}

class TorControl {
  private buf = ''
  private cur: Reply | null = null
  private dataMode = false
  private queue: { resolve: (r: Reply) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }[] = []
  onEvent: (r: Reply) => void = () => {}
  onClose: () => void = () => {}

  private constructor(private sock: net.Socket) {
    sock.setEncoding('utf8')
    sock.on('data', (d: string) => this.onData(d))
    const closed = (): void => {
      for (const q of this.queue.splice(0)) {
        clearTimeout(q.timer)
        q.reject(new Error('Tor control connection closed'))
      }
      this.onClose()
    }
    sock.on('close', closed)
    sock.on('error', () => {})
  }

  static connect(port: number): Promise<TorControl> {
    return new Promise((resolve, reject) => {
      const sock = net.connect({ host: '127.0.0.1', port })
      sock.once('connect', () => resolve(new TorControl(sock)))
      sock.once('error', reject)
    })
  }

  private onData(chunk: string): void {
    this.buf += chunk
    let i: number
    while ((i = this.buf.indexOf('\r\n')) >= 0) {
      const line = this.buf.slice(0, i)
      this.buf = this.buf.slice(i + 2)
      this.onLine(line)
    }
  }

  private onLine(line: string): void {
    if (this.dataMode) {
      if (line === '.') this.dataMode = false
      else this.cur?.lines.push(line.startsWith('..') ? line.slice(1) : line)
      return
    }
    const code = line.slice(0, 3)
    const kind = line[3]
    if (!this.cur) this.cur = { code, lines: [] }
    this.cur.lines.push(line.slice(4))
    if (kind === '+') {
      this.dataMode = true
      return
    }
    if (kind === ' ' || kind === undefined) {
      const r = this.cur
      this.cur = null
      if (code.startsWith('6')) this.onEvent(r)
      else {
        const q = this.queue.shift()
        if (q) {
          clearTimeout(q.timer)
          q.resolve(r)
        }
      }
    }
  }

  send(cmd: string, timeoutMs = 15_000): Promise<Reply> {
    if (/[\r\n]/.test(cmd)) return Promise.reject(new Error('Invalid control command'))
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const i = this.queue.findIndex((q) => q.timer === timer)
        if (i >= 0) this.queue.splice(i, 1)
        reject(new Error(`Tor did not answer "${cmd.split(' ')[0]}" in time`))
        this.close()
      }, timeoutMs)
      this.queue.push({ resolve, reject, timer })
      this.sock.write(cmd + '\r\n')
    })
  }

  /** Sends a command and throws unless tor answers 250. */
  async ok(cmd: string): Promise<Reply> {
    const r = await this.send(cmd)
    if (r.code !== '250') throw new Error(`Tor refused ${cmd.split(' ')[0]}: ${r.code} ${r.lines.join(' ')}`)
    return r
  }

  /** GETINFO key → value (single- or multi-line). */
  async getinfo(key: string): Promise<string> {
    const r = await this.ok(`GETINFO ${key}`)
    const first = r.lines[0] ?? ''
    const prefix = `${key}=`
    if (!first.startsWith(prefix)) return ''
    const rest = r.lines.slice(1, -1)
    return [first.slice(prefix.length), ...rest].filter((l, i) => i > 0 || l !== '').join('\n')
  }

  close(): void {
    this.sock.destroy()
  }
}

function kv(line: string, key: string): string {
  const quoted = new RegExp(`${key}="((?:[^"\\\\]|\\\\.)*)"`).exec(line)
  if (quoted) return quoted[1].replace(/\\(.)/g, '$1')
  const plain = new RegExp(`${key}=(\\S+)`).exec(line)
  return plain ? plain[1] : ''
}

function onBootstrapLine(line: string): void {
  const p = Number(kv(line, 'PROGRESS'))
  if (!Number.isFinite(p)) return
  const summary = kv(line, 'SUMMARY')
  status.progress = Math.max(0, Math.min(100, p))
  if (summary) status.summary = summary
  const warning = kv(line, 'WARNING')
  if (warning) status.error = `${warning}${kv(line, 'REASON') ? ` (${kv(line, 'REASON')})` : ''}`
  if (status.progress >= 100 && status.state === 'bootstrapping') {
    status.state = 'ready'
    status.error = ''
    status.circuits = true
    crashStreak = 0
    void goLive()
  }
  emit()
}

function onControlEvent(r: Reply): void {
  const line = r.lines[0] ?? ''
  if (!line.startsWith('STATUS_CLIENT')) return
  if (line.includes(' BOOTSTRAP ')) onBootstrapLine(line)
  else if (line.includes('CIRCUIT_ESTABLISHED')) {
    status.circuits = true
    emit()
  } else if (line.includes('CIRCUIT_NOT_ESTABLISHED')) {
    status.circuits = false
    status.error = `Tor can't build circuits right now (${kv(line, 'REASON') || 'network'}). Tor tabs will fail until it recovers.`
    log('warn', status.error)
    emit()
  }
}

// ---------------------------------------------------------------------------
// The Tor partition: proxy + kill switch
// ---------------------------------------------------------------------------
async function setTorProxy(live: boolean): Promise<void> {
  const ses = session.fromPartition(TOR_PARTITION)
  if (!live) proxyLive = false // block first, then swap the proxy
  await ses.setProxy({
    mode: 'fixed_servers',
    proxyRules: live ? `socks5://127.0.0.1:${socksPort}` : DEAD_PROXY,
    // "<-loopback>" removes Chromium's implicit localhost bypass: even
    // 127.0.0.1 goes to tor (which refuses it) instead of out directly.
    proxyBypassRules: '<-loopback>'
  })
  await ses.closeAllConnections()
  if (live) proxyLive = true
}

async function goLive(): Promise<void> {
  if (!socksPort) return
  try {
    await setTorProxy(true)
    log('app', `Tor tabs now route through SOCKS5 127.0.0.1:${socksPort}`)
  } catch (e) {
    status.state = 'error'
    status.error = `Couldn't route Tor tabs through tor: ${errMsg(e)}`
    await setTorProxy(false).catch(() => {})
  }
  emit()
}

async function killSwitch(reason: string): Promise<void> {
  proxyLive = false
  log('app', `Kill switch engaged: ${reason}`)
  emit()
  await setTorProxy(false).catch(() => {})
}

/** Called once at startup for the Tor partition (before any Tor window exists). */
export function configureTorSession(ses: Session, userAgent: string): void {
  void ses.setProxy({ mode: 'fixed_servers', proxyRules: DEAD_PROXY, proxyBypassRules: '<-loopback>' })
  ses.setUserAgent(userAgent, 'en-US,en')
  ses.setSpellCheckerEnabled(false)

  ses.webRequest.onBeforeRequest((details, cb) => {
    let u: URL
    try {
      u = new URL(details.url)
    } catch {
      return cb({ cancel: true })
    }
    if (!/^(https?|wss?):$/.test(u.protocol)) return cb({})
    if (!proxyLive) {
      blockedWhileDown++
      return cb({ cancel: true })
    }
    // Tor windows are HTTPS-only: a plain http page load never leaves; guardHttps reloads it as https.
    if (details.resourceType === 'mainFrame' && upgradable(details.url)) return cb({ cancel: true })
    if (isOnionHost(u.hostname) && !isValidOnionHost(u.hostname)) {
      log('app', 'Blocked a request to a malformed .onion address')
      return cb({ cancel: true })
    }
    cb({})
  })

  // Tor windows never grant device or location access, and never ask.
  const harmless = new Set(['fullscreen', 'pointerLock', 'clipboard-sanitized-write'])
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(harmless.has(permission)))
  ses.setPermissionCheckHandler((_wc, permission) => harmless.has(permission))
}

/**
 * The UI of a Tor window runs in its own in-memory partition that can load
 * the app's own files and nothing else, so things like a page's favicon URL
 * can never be fetched outside tor.
 */
export function configureTorUiSession(ses: Session, rendererOrigin: string | null): void {
  const devWs = rendererOrigin ? rendererOrigin.replace(/^http/, 'ws') : null
  ses.webRequest.onBeforeRequest((details, cb) => {
    const url = details.url
    if (/^(file|devtools|data|blob|chrome|chrome-extension):/i.test(url)) return cb({})
    if (rendererOrigin && (url === rendererOrigin || url.startsWith(rendererOrigin + '/'))) return cb({})
    if (devWs && (url === devWs || url.startsWith(devWs + '/'))) return cb({})
    cb({ cancel: true })
  })
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'clipboard-sanitized-write'))
}

// ---------------------------------------------------------------------------
// Process lifecycle
// ---------------------------------------------------------------------------
function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function waitForFile(file: string, timeoutMs: number, alive: () => boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const tick = (): void => {
      try {
        const s = fs.readFileSync(file, 'utf8')
        if (s.trim()) return resolve(s)
      } catch {
        /* not yet */
      }
      if (!alive()) return reject(new Error('tor exited during startup'))
      if (Date.now() - started > timeoutMs) return reject(new Error('tor did not open its control port in time'))
      setTimeout(tick, 100)
    }
    tick()
  })
}

/** For the self-test: tor's process id, and an override for "is Tor wanted?". */
export function torPid(): number | undefined {
  return proc?.pid
}
export function setTorWanted(fn: () => boolean): void {
  wanted = fn
}

export function initTor(opts: { wanted: () => boolean }): void {
  wanted = opts.wanted
  status.available = torAvailable()
  status.bridges = stores.settings.data.torBridges
}

export async function startTor(): Promise<TorStatus> {
  if (restartTimer) {
    clearTimeout(restartTimer)
    restartTimer = null
  }
  if (proc || status.state === 'starting' || status.state === 'bootstrapping' || status.state === 'ready') return getTorStatus()
  const paths = torPaths()
  status.available = fs.existsSync(paths.exe)
  status.bridges = stores.settings.data.torBridges
  if (!status.available) {
    status.state = 'error'
    status.error = 'The Tor program is missing from this build. Run "node scripts/fetch-tor.mjs" and rebuild.'
    emit()
    return getTorStatus()
  }

  stopping = false
  status.state = 'starting'
  status.progress = 0
  status.summary = 'Starting Tor'
  status.error = ''
  status.socks = ''
  status.circuits = false
  socksPort = 0
  emit()

  const dir = dataDir()
  const portFile = join(dir, 'control-port')
  const cookieFile = join(dir, 'control_auth_cookie')
  const torrc = join(dir, 'torrc')
  const defaults = join(dir, 'torrc-defaults')
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    fs.rmSync(portFile, { force: true })
    fs.writeFileSync(defaults, '# Intentionally empty: Q-metiooma passes its settings on the command line.\n')
    fs.writeFileSync(torrc, bridgeTorrc(stores.settings.data.torBridges, stores.settings.data.torCustomBridges))
    if (process.platform !== 'win32') fs.chmodSync(paths.exe, 0o755)
  } catch (e) {
    status.state = 'error'
    status.error = errMsg(e)
    emit()
    return getTorStatus()
  }

  const args = [
    '-f', torrc,
    '--defaults-torrc', defaults,
    '--DataDirectory', dir,
    '--SocksPort', '127.0.0.1:auto',
    '--ControlPort', '127.0.0.1:auto',
    '--ControlPortWriteToFile', portFile,
    '--CookieAuthentication', '1',
    '--CookieAuthFile', cookieFile,
    '--GeoIPFile', paths.geoip,
    '--GeoIPv6File', paths.geoip6,
    '--__OwningControllerProcess', String(process.pid),
    '--ClientOnly', '1',
    '--AvoidDiskWrites', '1',
    '--SafeLogging', '1',
    '--DormantCanceledByStartup', '1',
    '--Log', 'notice stdout'
  ]
  const env = { ...process.env }
  if (process.platform === 'linux') env.LD_LIBRARY_PATH = [paths.torDir, env.LD_LIBRARY_PATH].filter(Boolean).join(':')

  log('app', `Starting ${paths.exe}${stores.settings.data.torBridges !== 'none' ? ` with ${stores.settings.data.torBridges} bridges` : ''}`)
  const child = spawn(paths.exe, args, { cwd: paths.torDir, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  proc = child
  let alive = true

  const onOutput = (chunk: Buffer): void => {
    for (const raw of chunk.toString('utf8').split(/\r?\n/)) {
      const m = /^\w{3} \d{2} [\d:.]+ \[(\w+)\] (.*)$/.exec(raw.trim())
      if (!m) {
        if (raw.trim()) log('notice', raw.trim())
        continue
      }
      log(m[1], m[2])
      const b = /^Bootstrapped (\d+)% \(([^)]+)\): (.*)$/.exec(m[2])
      if (b && status.state === 'bootstrapping' && !control) onBootstrapLine(`PROGRESS=${b[1]} SUMMARY="${b[3].replace(/"/g, '')}"`)
    }
  }
  child.stdout?.on('data', onOutput)
  child.stderr?.on('data', onOutput)
  child.on('error', (e) => {
    log('err', `Couldn't run tor: ${e.message}`)
    status.error = `Couldn't run tor: ${e.message}`
    if (child.pid === undefined) {
      // It never started, so no 'exit' will follow.
      alive = false
      if (proc === child) proc = null
      status.state = 'error'
      emit()
    }
  })
  child.on('exit', (code, signal) => {
    alive = false
    if (proc === child) proc = null
    control?.close()
    control = null
    socksPort = 0
    status.socks = ''
    status.circuits = false
    const intentional = stopping
    log('app', `tor exited (${signal ?? `code ${code}`})`)
    void killSwitch(intentional ? 'Tor stopped' : 'Tor stopped unexpectedly')
    if (intentional) {
      status.state = 'off'
      status.progress = 0
      status.summary = ''
    } else {
      status.state = 'error'
      if (!status.error) status.error = `Tor stopped unexpectedly (${signal ?? `exit code ${code}`}).`
      scheduleRestart()
    }
    emit()
  })

  try {
    const portLine = await waitForFile(portFile, 30_000, () => alive)
    const port = Number(/PORT=127\.0\.0\.1:(\d+)/.exec(portLine)?.[1])
    if (!port) throw new Error('Unexpected control port file')
    const cookie = fs.readFileSync(cookieFile)
    if (cookie.length !== 32) throw new Error('Unexpected control cookie')
    const c = await TorControl.connect(port)
    c.onEvent = onControlEvent
    c.onClose = () => {
      if (control === c) control = null
    }
    await c.ok(`AUTHENTICATE ${cookie.toString('hex')}`)
    control = c
    // From here tor exits as soon as this connection closes (e.g. the browser crashes).
    await c.ok('TAKEOWNERSHIP')
    await c.ok('RESETCONF __OwningControllerProcess')
    await c.ok('SETEVENTS STATUS_CLIENT')
    status.version = await c.getinfo('version').catch(() => '')
    const socks = (await c.getinfo('net/listeners/socks')).replace(/"/g, '').split(/\s+/)[0] ?? ''
    socksPort = Number(/^127\.0\.0\.1:(\d+)$/.exec(socks)?.[1] ?? 0)
    if (!socksPort) throw new Error('tor did not open a SOCKS port')
    status.socks = socks
    status.state = 'bootstrapping'
    log('app', `Control port authenticated; SOCKS on ${socks}`)
    emit()
    onBootstrapLine(await c.getinfo('status/bootstrap-phase'))
  } catch (e) {
    log('err', errMsg(e))
    status.error = errMsg(e)
    if (alive) {
      stopping = false
      child.kill()
    }
  }
  return getTorStatus()
}

function scheduleRestart(): void {
  if (!stores.settings.data.torAutoReconnect || !wanted()) return
  if (crashStreak >= 5) {
    status.error += ' Gave up restarting after 5 tries; use Restart in the Tor Control Center.'
    return
  }
  const delay = [2, 5, 10, 20, 30][crashStreak] * 1000
  crashStreak++
  status.restarts++
  log('app', `Restarting tor in ${delay / 1000}s (attempt ${crashStreak})`)
  restartTimer = setTimeout(() => {
    restartTimer = null
    if (wanted()) void startTor()
  }, delay)
}

export async function stopTor(): Promise<TorStatus> {
  if (restartTimer) {
    clearTimeout(restartTimer)
    restartTimer = null
  }
  const child = proc
  if (!child) {
    await killSwitch('Tor off')
    status.state = 'off'
    status.progress = 0
    emit()
    return getTorStatus()
  }
  stopping = true
  status.state = 'stopping'
  await killSwitch('Stopping Tor')
  emit()
  await new Promise<void>((resolve) => {
    const done = (): void => resolve()
    child.once('exit', done)
    control?.send('SIGNAL SHUTDOWN', 3000).catch(() => {})
    setTimeout(() => {
      if (proc === child) child.kill()
    }, 3000)
    setTimeout(done, 6000)
  })
  return getTorStatus()
}

export async function restartTor(): Promise<TorStatus> {
  crashStreak = 0
  await stopTor()
  return startTor()
}

/** Synchronous best effort for app quit. */
export function killTorNow(): void {
  stopping = true
  proxyLive = false
  control?.close()
  proc?.kill()
}

/**
 * New Identity: asks tor for fresh circuits (SIGNAL NEWNYM) and wipes every
 * cookie, cache and connection of the Tor partition. The windows then close
 * their tabs. Reports failure rather than pretending.
 */
export async function newIdentity(): Promise<{ ok: boolean; error?: string }> {
  if (status.state !== 'ready' || !control) return { ok: false, error: 'Tor is not connected.' }
  const wait = status.lastIdentity + NEWNYM_COOLDOWN - Date.now()
  if (wait > 0) return { ok: false, error: `Tor allows a new identity every 10 seconds. Try again in ${Math.ceil(wait / 1000)}s.` }
  try {
    await control.ok('SIGNAL NEWNYM')
  } catch (e) {
    return { ok: false, error: errMsg(e) }
  }
  const ses = session.fromPartition(TOR_PARTITION)
  try {
    await ses.clearStorageData()
    await ses.clearCache()
    await ses.clearAuthCache()
    await ses.clearHostResolverCache()
    await ses.closeAllConnections()
  } catch (e) {
    return { ok: false, error: `Tor switched circuits, but clearing browsing data failed: ${errMsg(e)}` }
  }
  status.lastIdentity = Date.now()
  relayCache.clear()
  log('app', 'New identity: new circuits requested, Tor browsing data cleared')
  emit()
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Circuit display
// ---------------------------------------------------------------------------
async function relayInfo(c: TorControl, fp: string, nick: string): Promise<RelayInfo> {
  const hit = relayCache.get(fp)
  if (hit) return hit
  const info: RelayInfo = { fingerprint: fp, nickname: nick, ip: '', country: '', bridge: false }
  try {
    const ns = await c.getinfo(`ns/id/${fp}`)
    const r = ns.split('\n').find((l) => l.startsWith('r '))?.split(' ')
    if (r && r.length >= 7) {
      info.nickname = r[1]
      info.ip = r[6]
      if (/^\d+\.\d+\.\d+\.\d+$/.test(info.ip)) info.country = (await c.getinfo(`ip-to-country/${info.ip}`).catch(() => '')).toLowerCase()
    }
  } catch {
    // Not in the consensus: a bridge (or a relay that just left).
    info.bridge = stores.settings.data.torBridges !== 'none'
  }
  relayCache.set(fp, info)
  return info
}

export async function torCircuits(): Promise<CircuitInfo[]> {
  const c = control
  if (!c || status.state !== 'ready') return []
  const circ = await c.getinfo('circuit-status')
  const streams = await c.getinfo('stream-status').catch(() => '')
  const targets = new Map<string, Set<string>>()
  for (const l of streams.split('\n')) {
    const p = l.trim().split(' ')
    if (p.length >= 4) {
      const host = p[3].replace(/:\d+$/, '')
      if (!targets.has(p[2])) targets.set(p[2], new Set())
      targets.get(p[2])!.add(host)
    }
  }
  const out: CircuitInfo[] = []
  for (const l of circ.split('\n')) {
    const p = l.trim().split(' ')
    if (p.length < 3 || p[1] !== 'BUILT' || !/^\d+$/.test(p[0])) continue
    const purpose = kv(l, 'PURPOSE') || 'GENERAL'
    if (!/^(GENERAL|HS_CLIENT_REND|HS_CLIENT_INTRO|CONFLUX_LINKED)$/.test(purpose)) continue
    const hops = p[2].split(',').map((h) => {
      const m = /^\$([0-9A-F]{40})(?:[~=](\w+))?$/.exec(h)
      return m ? { fp: m[1], nick: m[2] ?? '' } : null
    })
    if (hops.some((h) => !h)) continue
    const relays: RelayInfo[] = []
    for (const h of hops) relays.push(await relayInfo(c, h!.fp, h!.nick))
    const created = Date.parse(kv(l, 'TIME_CREATED') + 'Z')
    out.push({ id: p[0], purpose, built: Number.isFinite(created) ? created : 0, relays, targets: [...(targets.get(p[0]) ?? [])] })
  }
  out.sort((a, b) => b.targets.length - a.targets.length || b.built - a.built)
  return out.slice(0, 12)
}

/** Asks check.torproject.org, through the Tor partition, whether traffic exits via Tor. */
export async function checkTorConnection(): Promise<{ ok: boolean; isTor?: boolean; ip?: string; error?: string }> {
  if (!proxyLive) return { ok: false, error: 'Tor is not connected; the kill switch is blocking all Tor traffic.' }
  try {
    const res = await session.fromPartition(TOR_PARTITION).fetch('https://check.torproject.org/api/ip', { cache: 'no-store' })
    const json = (await res.json()) as { IsTor?: boolean; IP?: string }
    return { ok: true, isTor: !!json.IsTor, ip: String(json.IP ?? '') }
  } catch (e) {
    return { ok: false, error: errMsg(e) }
  }
}

export function blockedWhileDownCount(): number {
  return blockedWhileDown
}
