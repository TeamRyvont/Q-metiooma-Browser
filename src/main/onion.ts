/**
 * .onion address handling (rend-spec-v3, "Encoding onion addresses").
 *
 * A v3 address is base32(PUBKEY | CHECKSUM | VERSION) + ".onion", where
 *   PUBKEY   = 32-byte ed25519 public key
 *   CHECKSUM = SHA3-256(".onion checksum" | PUBKEY | VERSION)[:2]
 *   VERSION  = 0x03
 * which encodes to exactly 56 base32 characters. v2 (16 characters) was
 * retired by the Tor network in 2021 and is rejected.
 */

const B32 = 'abcdefghijklmnopqrstuvwxyz234567'

// ---------------------------------------------------------------------------
// SHA3-256 (FIPS 202). Electron's BoringSSL has no SHA-3, so it lives here.
// Only used on 35-byte inputs, and results are cached per address.
// ---------------------------------------------------------------------------
const MASK = (1n << 64n) - 1n
const RC = [
  0x1n, 0x8082n, 0x800000000000808an, 0x8000000080008000n, 0x808bn, 0x80000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x8an, 0x88n, 0x80008009n, 0x8000000an, 0x8000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x800an, 0x800000008000000an, 0x8000000080008081n, 0x8000000000008080n, 0x80000001n, 0x8000000080008008n
]
// Rotation offsets ROT[x][y].
const ROT = [
  [0, 36, 3, 41, 18],
  [1, 44, 10, 45, 2],
  [62, 6, 43, 15, 61],
  [28, 55, 25, 21, 56],
  [27, 20, 39, 8, 14]
]

function rotl(v: bigint, n: number): bigint {
  return n === 0 ? v : ((v << BigInt(n)) | (v >> BigInt(64 - n))) & MASK
}

function keccakF(a: bigint[]): void {
  const c = new Array<bigint>(5)
  const b = new Array<bigint>(25)
  for (let round = 0; round < 24; round++) {
    for (let x = 0; x < 5; x++) c[x] = a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20]
    for (let x = 0; x < 5; x++) {
      const d = c[(x + 4) % 5] ^ rotl(c[(x + 1) % 5], 1)
      for (let y = 0; y < 25; y += 5) a[x + y] ^= d
    }
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(a[x + 5 * y], ROT[x][y])
    for (let y = 0; y < 25; y += 5) for (let x = 0; x < 5; x++) a[x + y] = b[x + y] ^ (~b[((x + 1) % 5) + y] & MASK & b[((x + 2) % 5) + y])
    a[0] ^= RC[round]
  }
}

export function sha3_256(data: Uint8Array): Buffer {
  const rate = 136
  const padded = new Uint8Array(Math.ceil((data.length + 1) / rate) * rate)
  padded.set(data)
  padded[data.length] ^= 0x06
  padded[padded.length - 1] ^= 0x80
  const a = new Array<bigint>(25).fill(0n)
  for (let off = 0; off < padded.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) {
      let lane = 0n
      for (let j = 7; j >= 0; j--) lane = (lane << 8n) | BigInt(padded[off + i * 8 + j])
      a[i] ^= lane
    }
    keccakF(a)
  }
  const out = Buffer.alloc(32)
  for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) out[i * 8 + j] = Number((a[i] >> BigInt(8 * j)) & 0xffn)
  return out
}

export function isOnionHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '')
  return h === 'onion' || h.endsWith('.onion')
}

/** The 56-character service id of a host such as www.<id>.onion, or null. */
export function onionServiceId(host: string): string | null {
  const labels = host.toLowerCase().replace(/\.$/, '').split('.')
  if (labels.length < 2 || labels[labels.length - 1] !== 'onion') return null
  return labels[labels.length - 2] || null
}

function base32Decode(s: string): Buffer | null {
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const c of s) {
    const v = B32.indexOf(c)
    if (v < 0) return null
    value = (value << 5) | v
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

const idCache = new Map<string, boolean>()

/** True only for a well-formed v3 onion service id with a correct checksum. */
export function isValidOnionV3Id(id: string): boolean {
  if (!/^[a-z2-7]{56}$/.test(id)) return false
  const hit = idCache.get(id)
  if (hit !== undefined) return hit
  const ok = checkV3(id)
  if (idCache.size > 500) idCache.clear()
  idCache.set(id, ok)
  return ok
}

function checkV3(id: string): boolean {
  const raw = base32Decode(id)
  if (!raw || raw.length !== 35) return false
  const pubkey = raw.subarray(0, 32)
  const checksum = raw.subarray(32, 34)
  const version = raw[34]
  if (version !== 3) return false
  const want = sha3_256(Buffer.concat([Buffer.from('.onion checksum'), pubkey, Buffer.from([version])])).subarray(0, 2)
  return want.equals(checksum)
}

/** Host is a .onion name and its service id is a valid v3 address. Subdomains are allowed. */
export function isValidOnionHost(host: string): boolean {
  const id = onionServiceId(host)
  if (!id || !isValidOnionV3Id(id)) return false
  // Every label before the service id must be a plain DNS label.
  const labels = host.toLowerCase().replace(/\.$/, '').split('.').slice(0, -2)
  return labels.every((l) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(l))
}

export function hostOfUrl(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}
