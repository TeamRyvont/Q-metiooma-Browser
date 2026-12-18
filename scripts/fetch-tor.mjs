// Downloads the Tor Expert Bundle that ships inside Q-metiooma Browser and
// checks it against a pinned SHA-256 before unpacking it.
//
//   node scripts/fetch-tor.mjs                 # bundles for this OS's build targets
//   node scripts/fetch-tor.mjs darwin-arm64    # a specific one
//   node scripts/fetch-tor.mjs win32-x64 --archive path/to/tor-expert-bundle.tar.gz
//
// The hashes below come from sha256sums-signed-build.txt of Tor Browser
// 16.0.4. That file's signature was checked with gpgv against the Tor Browser
// Developers signing key (EF6E 286D DA85 EA2A 4BA7  DE68 4E2C 6E87 9329 8290)
// before the hashes were copied here. When you update TOR_VERSION, repeat that
// check: download the new sums file and its .asc, run
//   gpgv --keyring tor-browser-developers.gpg sha256sums-signed-build.txt.asc sha256sums-signed-build.txt
// and only then replace the hashes.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const TOR_VERSION = '16.0.4'
const BASE = `https://dist.torproject.org/torbrowser/${TOR_VERSION}`

const BUNDLES = {
  'win32-x64': { file: 'windows-x86_64', sha256: 'a604c095282582fb7a466a47c945715f0ea148cbe8bbfe71a070970c702dbbd9' },
  'darwin-x64': { file: 'macos-x86_64', sha256: 'ef8d2b4e251b4649816caccac4b1006c0b44aa1d61ee7f08f3e10bb7724a6fd0' },
  'darwin-arm64': { file: 'macos-aarch64', sha256: 'cad68d130daeaa24a10a6dd3c42174f5c20cbc0a91e84a9e0a88422fafebf0c8' },
  'linux-x64': { file: 'linux-x86_64', sha256: 'a5ac5838df392c793e98170ff86b4de01d85e9ac11a6471e5c8b6b60c83fc6c7' },
  'linux-arm64': { file: 'linux-aarch64', sha256: 'e0d3c391e5e94a9052e2a88c3d37548923b6f4a1b6011645d399a0ee7932ce98' }
}

// What each OS's electron-builder config packages. Windows on ARM runs the
// x64 tor under emulation, so one Windows bundle covers both installers.
const DEFAULT_TARGETS = {
  win32: ['win32-x64'],
  darwin: ['darwin-x64', 'darwin-arm64'],
  linux: ['linux-x64']
}

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([a-z]:)/i, '$1')), '..')
const args = process.argv.slice(2)
const archiveIdx = args.indexOf('--archive')
const localArchive = archiveIdx >= 0 ? args.splice(archiveIdx, 2)[1] : null
const targets = args.length ? args : DEFAULT_TARGETS[process.platform] ?? []

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

async function fetchBundle(target) {
  const b = BUNDLES[target]
  if (!b) throw new Error(`Unknown target ${target}. Known: ${Object.keys(BUNDLES).join(', ')}`)
  const dest = path.join(root, 'resources', 'tor', target)
  const stamp = path.join(dest, '.bundle-sha256')
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8').trim() === b.sha256) {
    console.log(`${target}: Tor ${TOR_VERSION} already present`)
    return
  }

  const name = `tor-expert-bundle-${b.file}-${TOR_VERSION}.tar.gz`
  let data
  if (localArchive) {
    data = fs.readFileSync(localArchive)
  } else {
    console.log(`${target}: downloading ${name}`)
    const res = await fetch(`${BASE}/${name}`)
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`)
    data = Buffer.from(await res.arrayBuffer())
  }
  const got = sha256(data)
  if (got !== b.sha256) throw new Error(`${name}: SHA-256 mismatch (expected ${b.sha256}, got ${got}). Not unpacking.`)

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qm-tor-'))
  try {
    const archive = path.join(tmp, name)
    fs.writeFileSync(archive, data)
    const out = path.join(tmp, 'x')
    fs.mkdirSync(out)
    // Relative paths: GNU tar reads "C:\..." as a remote host.
    const r = spawnSync('tar', ['-xzf', name, '-C', 'x'], { cwd: tmp, stdio: 'inherit' })
    if (r.status !== 0) throw new Error(`tar failed for ${name}`)
    const exe = path.join(out, 'tor', target.startsWith('win32') ? 'tor.exe' : 'tor')
    if (!fs.existsSync(exe)) throw new Error(`${name}: no tor binary inside`)
    fs.rmSync(dest, { recursive: true, force: true })
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.cpSync(out, dest, { recursive: true })
    fs.writeFileSync(stamp, b.sha256 + '\n')
    console.log(`${target}: Tor ${TOR_VERSION} verified and unpacked to resources/tor/${target}`)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

for (const t of targets) await fetchBundle(t)
