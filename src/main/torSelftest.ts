import { app, BrowserWindow, session } from 'electron'
import net from 'net'
import fs from 'fs'
import { join } from 'path'
import { randomBytes } from 'crypto'
import {
  TOR_PARTITION,
  startTor,
  stopTor,
  getTorStatus,
  newIdentity,
  checkTorConnection,
  torCircuits,
  torPid,
  setTorWanted,
  onTorStatus
} from './tor'
import { isValidOnionHost, isValidOnionV3Id } from './onion'

/**
 * Tor self-test. Runs against the real bundled tor and the real Tor network:
 *   QOU_TOR_SELFTEST=results.json  electron .
 * Results (and the host names used for the DNS-leak check) go to the JSON
 * file; the app quits when done. The only onion service contacted is the Tor
 * Project's own (torproject.org).
 */

// The Tor Project's official onion address for www.torproject.org.
const TORPROJECT_ONION = '2gzyxa5ihm7nsggfxnu52rck2vv4rvmdlkiu3zzui5du4xyclen53wid'

interface Result {
  name: string
  pass: boolean
  detail: string
}

const results: Result[] = []
const extra: Record<string, unknown> = {}

function record(name: string, pass: boolean, detail: string): void {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name} — ${detail}`)
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

async function waitFor(cond: () => boolean, timeoutMs: number): Promise<boolean> {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    if (cond()) return true
    await sleep(250)
  }
  return cond()
}

/** Loads a URL in a hidden window of the given partition; resolves with the outcome. */
function load(partition: string, url: string, timeoutMs = 60_000): Promise<{ ok: boolean; code: number; desc: string; title: string; win: BrowserWindow }> {
  const win = new BrowserWindow({ show: false, webPreferences: { partition, sandbox: true, contextIsolation: true } })
  if (partition === TOR_PARTITION) win.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
  return new Promise((resolve) => {
    let done = false
    const finish = (ok: boolean, code: number, desc: string): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve({ ok, code, desc, title: win.isDestroyed() ? '' : win.webContents.getTitle(), win })
    }
    const timer = setTimeout(() => finish(false, 0, 'timeout'), timeoutMs)
    win.webContents.once('did-finish-load', () => finish(true, 0, ''))
    win.webContents.on('did-fail-load', (_e, code, desc, _u, isMain) => {
      if (isMain && code !== -3) finish(false, code, desc)
    })
    win.loadURL(url).catch(() => {})
  })
}

async function closeAfter<T extends { win: BrowserWindow }>(p: Promise<T>): Promise<T> {
  const r = await p
  if (!r.win.isDestroyed()) r.win.destroy()
  return r
}

function controlPortFromFile(): number {
  const s = fs.readFileSync(join(app.getPath('userData'), 'tor', 'control-port'), 'utf8')
  return Number(/PORT=127\.0\.0\.1:(\d+)/.exec(s)?.[1] ?? 0)
}

function rawControl(port: number, line: string): Promise<string> {
  return new Promise((resolve) => {
    const sock = net.connect({ host: '127.0.0.1', port })
    let buf = ''
    sock.setEncoding('utf8')
    sock.on('connect', () => sock.write(line + '\r\n'))
    sock.on('data', (d: string) => (buf += d))
    sock.on('close', () => resolve(buf))
    sock.on('error', (e) => resolve(`error: ${e.message}`))
    setTimeout(() => sock.destroy(), 3000)
  })
}

async function directIp(): Promise<string> {
  try {
    const res = await session.defaultSession.fetch('https://check.torproject.org/api/ip', { cache: 'no-store' })
    const j = (await res.json()) as { IsTor: boolean; IP: string }
    return `${j.IP}${j.IsTor ? ' (tor?!)' : ''}`
  } catch (e) {
    return `error ${(e as Error).message}`
  }
}

async function run(outFile: string): Promise<void> {
  const torSes = session.fromPartition(TOR_PARTITION)
  const normal = 'persist:qou'
  const progress = new Set<number>()
  onTorStatus((s) => progress.add(s.progress))
  let wanted = true
  setTorWanted(() => wanted)

  // 1. Onion address validation
  const valid = isValidOnionV3Id(TORPROJECT_ONION)
  const flipped = TORPROJECT_ONION.slice(0, 10) + (TORPROJECT_ONION[10] === 'a' ? 'b' : 'a') + TORPROJECT_ONION.slice(11)
  const cases: [string, boolean][] = [
    [`${TORPROJECT_ONION}.onion`, true],
    [`www.${TORPROJECT_ONION}.onion`, true],
    [`${flipped}.onion`, false],
    [`${TORPROJECT_ONION.slice(0, 55)}.onion`, false],
    ['expyuzz4wqqyqhjn.onion', false], // retired v2 format
    [`${'a'.repeat(56)}.onion`, false],
    [`bad_label.${TORPROJECT_ONION}.onion`, false],
    ['onion', false],
    ['example.com', false]
  ]
  const wrong = cases.filter(([h, want]) => isValidOnionHost(h) !== want).map(([h]) => h)
  record('Onion v3 validation', valid && wrong.length === 0, wrong.length ? `wrong for: ${wrong.join(', ')}` : `${cases.length} cases correct (checksum, length, version, v2 rejected, subdomains)`)

  // 2. Kill switch before tor runs
  const proxyDown = await torSes.resolveProxy('https://example.com/')
  const blockedEarly = await closeAfter(load(TOR_PARTITION, 'https://example.com/', 15_000))
  record('Kill switch before Tor starts', !blockedEarly.ok && blockedEarly.code === -20 && !/DIRECT/i.test(proxyDown),
    `page load: ${blockedEarly.ok ? 'LOADED' : `blocked (${blockedEarly.code} ${blockedEarly.desc})`}; proxy: "${proxyDown}"`)

  // 3. Startup + bootstrap
  const t0 = Date.now()
  await startTor()
  const ready = await waitFor(() => getTorStatus().state === 'ready' && !getTorStatus().killSwitch, 180_000)
  const st = getTorStatus()
  record('Tor startup and bootstrap', ready, `${st.state} ${st.progress}% in ${((Date.now() - t0) / 1000).toFixed(1)}s; progress seen: ${[...progress].sort((a, b) => a - b).join(',')}; ${st.version}`)
  if (!ready) {
    record('ABORT', false, `tor did not bootstrap: ${st.error}`)
    return finish(outFile)
  }

  // 4. SOCKS5 + control port bound to loopback, control port needs auth
  const proxyUp = await torSes.resolveProxy('https://example.com/')
  const cport = controlPortFromFile()
  const unauth = await rawControl(cport, 'GETINFO version')
  record('SOCKS5 proxy on loopback', /^127\.0\.0\.1:\d+$/.test(st.socks) && proxyUp === `SOCKS5 ${st.socks}`, `socks ${st.socks}; Tor partition proxy "${proxyUp}"`)
  record('ControlPort requires authentication', /^51[45] /m.test(unauth) && !/250/.test(unauth), `unauthenticated GETINFO got: ${unauth.trim().split('\r\n')[0]}`)

  // 5. Traffic really exits through Tor
  const direct = await directIp()
  const chk = await checkTorConnection()
  record('Traffic exits through Tor (check.torproject.org)', chk.ok && chk.isTor === true && !direct.startsWith(chk.ip ?? '#'),
    `Tor partition: IsTor=${chk.isTor} exit ${chk.ip ?? chk.error}; normal session (direct): ${direct}`)
  extra.exitBefore = chk.ip

  // 6. Onion service
  const onion = await closeAfter(load(TOR_PARTITION, `http://${TORPROJECT_ONION}.onion/`, 120_000))
  record('Onion service reachable (torproject.org onion)', onion.ok, onion.ok ? `loaded "${onion.title}"` : `failed ${onion.code} ${onion.desc}`)

  // 7. Malformed onion blocked before tor sees it
  const bad = await closeAfter(load(TOR_PARTITION, `http://${flipped}.onion/`, 20_000))
  record('Malformed onion address blocked', !bad.ok && bad.code === -20, `${bad.ok ? 'LOADED' : `${bad.code} ${bad.desc}`}`)

  // 8. Onion in a normal window never resolves
  const t8 = Date.now()
  const leakOnion = await closeAfter(load(normal, `http://${TORPROJECT_ONION}.onion/`, 20_000))
  record('Onion in a normal window does not load', !leakOnion.ok, `${leakOnion.ok ? 'LOADED' : `${leakOnion.code} ${leakOnion.desc}`} after ${Date.now() - t8}ms`)
  extra.onionHost = `${TORPROJECT_ONION}.onion`

  // 9. DNS leaks, from Chromium's own net-log of each partition: names opened in
  //    Tor must never reach a local host-resolver job; a control name opened in a
  //    normal window must (proving the method can see a lookup).
  const tag = randomBytes(5).toString('hex')
  const torNames = [`qmleak-${tag}-a.example.com`, `qmleak-${tag}-b.wikipedia.org`, `${TORPROJECT_ONION}.onion`]
  const controlName = `qmleak-${tag}-ctrl.example.com`
  const dir = fs.mkdtempSync(join(app.getPath('temp'), 'qm-netlog-'))
  const torLog = join(dir, 'tor.json')
  const normalLog = join(dir, 'normal.json')
  const normalSes = session.fromPartition(normal)
  await torSes.netLog.startLogging(torLog, { captureMode: 'everything' })
  await normalSes.netLog.startLogging(normalLog, { captureMode: 'everything' })
  for (const h of torNames) await closeAfter(load(TOR_PARTITION, `https://${h}/`, 60_000))
  await closeAfter(load(normal, `https://${controlName}/`, 20_000))
  await closeAfter(load(normal, `http://${TORPROJECT_ONION}.onion/`, 20_000))
  await torSes.netLog.stopLogging()
  await normalSes.netLog.stopLogging()
  const torRes = resolverLookups(torLog)
  const normalRes = resolverLookups(normalLog)
  const hit = (list: Lookup[], name: string, network: boolean): boolean => list.some((l) => l.host.includes(name) && l.network === network)
  const leaked = torNames.filter((n) => hit(torRes, n, true) || hit(normalRes, n, true))
  const localOnly = torNames.filter((n) => hit(torRes, n, false))
  const socksDomains = torNames.filter((n) => fs.readFileSync(torLog, 'utf8').includes(n))
  const controlSeen = hit(normalRes, controlName, true)
  record('No DNS leaks (Chromium net-log)', leaked.length === 0 && controlSeen && socksDomains.length === torNames.length,
    `Tor names sent to a DNS server from this computer: ${leaked.length ? leaked.join(', ') : 'none'}; ` +
      `Tor names handed to tor over SOCKS5: ${socksDomains.length}/${torNames.length}; ` +
      `local-only lookups (cache/hosts file, no network; Chromium's network-quality check): ${localOnly.length}; ` +
      `control name looked up over DNS: ${controlSeen ? 'yes (the method sees real lookups)' : 'NO (method blind)'}`)
  fs.rmSync(dir, { recursive: true, force: true })

  // 10. WebRTC cannot gather non-proxied candidates
  const rtcWin = await load(TOR_PARTITION, `http://${TORPROJECT_ONION}.onion/`, 120_000)
  let candidates: string[] = []
  try {
    candidates = await rtcWin.win.webContents.executeJavaScript(`new Promise((resolve) => {
      const out = []
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
      pc.createDataChannel('x')
      pc.onicecandidate = (e) => { if (e.candidate) out.push(e.candidate.candidate) }
      pc.createOffer().then((o) => pc.setLocalDescription(o))
      setTimeout(() => { pc.close(); resolve(out) }, 5000)
    })`)
  } catch (e) {
    candidates = [`error ${(e as Error).message}`]
  }
  rtcWin.win.destroy()
  const udp = candidates.filter((c) => / udp /i.test(c))
  record('WebRTC: no UDP/IP-revealing candidates', udp.length === 0, `${candidates.length} candidates, ${udp.length} UDP${udp.length ? `: ${udp.join(' | ')}` : ''}`)

  // 11. Storage isolation
  await torSes.cookies.set({ url: 'https://example.com', name: 'qm_tor_probe', value: '1' })
  const inNormal = await session.fromPartition(normal).cookies.get({ name: 'qm_tor_probe' })
  const inIncog = await session.fromPartition('qou-incognito').cookies.get({ name: 'qm_tor_probe' })
  const inTor = await torSes.cookies.get({ name: 'qm_tor_probe' })
  record('Tor storage isolated from other windows', inTor.length === 1 && inNormal.length === 0 && inIncog.length === 0 && !torSes.isPersistent(),
    `tor:${inTor.length} normal:${inNormal.length} incognito:${inIncog.length}; tor partition persistent=${torSes.isPersistent()}`)

  // 12. Circuits are real
  const circ = await torCircuits()
  const hops = circ.flatMap((c) => c.relays)
  record('Circuit info from tor', circ.length > 0 && hops.every((r) => /^[0-9A-F]{40}$/.test(r.fingerprint)),
    `${circ.length} circuits, e.g. ${circ[0] ? circ[0].relays.map((r) => `${r.nickname}(${r.country || '?'})`).join(' → ') + ` for ${circ[0].targets.join(',') || 'idle'}` : 'none'}`)

  // 13. New identity
  const ni = await newIdentity()
  const afterCookie = await torSes.cookies.get({ name: 'qm_tor_probe' })
  const again = await newIdentity()
  const chk2 = await checkTorConnection()
  record('New identity', ni.ok && afterCookie.length === 0 && !again.ok,
    `NEWNYM ${ni.ok ? 'accepted' : `failed: ${ni.error}`}; cookies after: ${afterCookie.length}; immediate repeat refused: "${again.error}"; exit before ${extra.exitBefore}, after ${chk2.ip} (${chk2.ip === extra.exitBefore ? 'same exit — Tor may reuse an exit; circuits were still renewed' : 'changed'})`)

  // 14. Crash recovery + kill switch during the outage
  const pid = torPid()
  const before = getTorStatus().restarts
  if (pid) process.kill(pid)
  const sawDown = await waitFor(() => getTorStatus().killSwitch, 10_000)
  const duringOutage = await closeAfter(load(TOR_PARTITION, 'https://example.com/', 10_000))
  const proxyDuring = await torSes.resolveProxy('https://example.com/')
  record('Kill switch when tor crashes', sawDown && !duringOutage.ok && duringOutage.code === -20 && !/DIRECT/i.test(proxyDuring),
    `kill switch ${sawDown ? 'engaged' : 'NOT engaged'}; request during outage: ${duringOutage.ok ? 'LOADED' : `${duringOutage.code} ${duringOutage.desc}`}; proxy "${proxyDuring}"`)
  const recovered = await waitFor(() => getTorStatus().state === 'ready' && !getTorStatus().killSwitch, 120_000)
  const chk3 = recovered ? await checkTorConnection() : { ok: false, isTor: false }
  record('Crash recovery (auto-reconnect)', recovered && getTorStatus().restarts === before + 1 && !!chk3.isTor,
    `restarts ${before} → ${getTorStatus().restarts}; state ${getTorStatus().state}; IsTor after restart: ${chk3.isTor}`)

  // 15. Clean stop: kill switch, no fallback, tor gone
  wanted = false
  const lastPid = torPid()
  await stopTor()
  const gone = lastPid ? !isAlive(lastPid) : false
  const afterStop = await closeAfter(load(TOR_PARTITION, 'https://example.com/', 10_000))
  const proxyAfter = await torSes.resolveProxy('https://example.com/')
  record('Shutdown: tor exits, Tor tabs stay blocked (no fallback)', gone && !afterStop.ok && afterStop.code === -20 && getTorStatus().state === 'off' && !/DIRECT/i.test(proxyAfter),
    `tor process ${gone ? 'exited' : 'STILL RUNNING'}; request: ${afterStop.ok ? 'LOADED' : `${afterStop.code} ${afterStop.desc}`}; proxy "${proxyAfter}"`)

  finish(outFile)
}

interface Lookup {
  host: string
  /** The job included a task that queries the network (system resolver, DNS, secure DNS or mDNS). */
  network: boolean
}

// Chromium's HostResolverManager task types: 0 SYSTEM, 1 DNS, 2 SECURE_DNS, 3 MDNS,
// 4 CACHE_LOOKUP, 5/6 cache lookups, 7 CONFIG_PRESET, 8 NAT64, 9 HOSTS.
const NETWORK_TASKS = new Set([0, 1, 2, 3])

/** Host-resolver requests in a net-log file, with whether each could have touched the network. */
function resolverLookups(file: string): Lookup[] {
  const raw = fs.readFileSync(file, 'utf8').trim()
  let log: { constants: { logEventTypes: Record<string, number> }; events: { type: number; phase: number; source: { id: number }; params?: Record<string, unknown> }[] }
  try {
    log = JSON.parse(raw)
  } catch {
    log = JSON.parse(raw.replace(/,?\s*$/, '') + ']}')
  }
  const T = log.constants.logEventTypes
  const current = new Map<number, Lookup>()
  const out: Lookup[] = []
  for (const e of log.events ?? []) {
    if (e.type === T.HOST_RESOLVER_MANAGER_REQUEST && e.phase === 1 && typeof e.params?.host === 'string') {
      const l = { host: e.params.host as string, network: false }
      current.set(e.source.id, l)
      out.push(l)
    } else if (e.type === T.HOST_RESOLVER_MANAGER_TASK_SEQUENCE_CREATED) {
      const l = current.get(e.source.id)
      const tasks = (e.params?.tasks as number[]) ?? []
      if (l && tasks.some((t) => NETWORK_TASKS.has(t))) l.network = true
    } else if (e.type === T.HOST_RESOLVER_MANAGER_REQUEST && e.phase === 2) {
      current.delete(e.source.id)
    }
  }
  return out
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function finish(outFile: string): void {
  fs.writeFileSync(outFile, JSON.stringify({ when: new Date().toISOString(), results, extra }, null, 2))
  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  app.exit(failed ? 1 : 0)
}

export function runTorSelftest(outFile: string): void {
  run(outFile).catch((e) => {
    record('ABORT', false, String(e?.stack ?? e))
    finish(outFile)
  })
}
