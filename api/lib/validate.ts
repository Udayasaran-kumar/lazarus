/**
 * SSRF-safe URL validation helpers for the Lazarus API function.
 *
 * This module is intentionally pure — no network I/O — so it can be unit
 * tested without a live server.
 */

// ---------------------------------------------------------------------------
// URL validation
// ---------------------------------------------------------------------------

export interface ValidationResult {
  valid: boolean
  reason?: string
}

/**
 * Validate a single URL string against the SSRF-prevention rules:
 * - Scheme must be `http` or `https`.
 * - Port must be 80, 443, or absent.
 * - URL must be ≤ 2,048 characters.
 */
export function validateUrl(raw: string): ValidationResult {
  if (raw.length > 2048) {
    return { valid: false, reason: 'URL exceeds 2,048 characters' }
  }

  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return { valid: false, reason: 'URL could not be parsed' }
  }

  const scheme = parsed.protocol // includes trailing ':'
  if (scheme !== 'http:' && scheme !== 'https:') {
    return { valid: false, reason: `Scheme "${scheme.slice(0, -1)}" is not allowed; only http and https are permitted` }
  }

  // `URL.port` is an empty string when the port is absent (default for scheme).
  const portStr = parsed.port
  if (portStr !== '') {
    const port = parseInt(portStr, 10)
    if (port !== 80 && port !== 443) {
      return { valid: false, reason: `Port ${port} is not allowed; only ports 80 and 443 are permitted` }
    }
  }

  return { valid: true }
}

// ---------------------------------------------------------------------------
// Private / reserved IP detection
// ---------------------------------------------------------------------------

/**
 * Convert a dotted-decimal IPv4 string to a 32-bit unsigned integer.
 * Returns NaN for any input that is not exactly four decimal octets in
 * the range 0–255 — callers must treat NaN as blocked (fail-closed).
 */
function ipv4ToInt(ip: string): number {
  const parts = ip.split('.')
  if (parts.length !== 4) return NaN
  let n = 0
  for (const part of parts) {
    // Reject empty strings, non-numeric chars, leading zeros (octal), floats
    if (!/^\d+$/.test(part)) return NaN
    const byte = Number(part)
    if (byte < 0 || byte > 255) return NaN
    n = (n * 256 + byte) >>> 0
  }
  return n
}

/** Check whether a 32-bit IPv4 int falls within a CIDR block (prefix, bits). */
function inRange(addr: number, prefix: number, bits: number): boolean {
  const mask = bits === 32 ? 0xffffffff : (~(0xffffffff >>> bits)) >>> 0
  return (addr & mask) >>> 0 === (prefix & mask) >>> 0
}

/** Blocked IPv4 ranges per the spec. */
const IPV4_BLOCKED_RANGES: Array<[string, number]> = [
  ['127.0.0.0', 8],    // loopback
  ['10.0.0.0', 8],     // private
  ['172.16.0.0', 12],  // private
  ['192.168.0.0', 16], // private
  ['169.254.0.0', 16], // link-local
  ['100.64.0.0', 10],  // carrier-grade NAT
  ['0.0.0.0', 8],      // "this network"
  ['224.0.0.0', 4],    // multicast
  ['240.0.0.0', 4],    // reserved (covers through 255.255.255.255)
]

/**
 * Check whether a dotted-decimal IPv4 string is in a private/reserved range.
 * Fail-closed: returns true (blocked) when the address cannot be parsed.
 */
function isPrivateIpv4(ip: string): boolean {
  const addr = ipv4ToInt(ip)
  if (isNaN(addr)) return true // fail-closed
  for (const [prefix, bits] of IPV4_BLOCKED_RANGES) {
    if (inRange(addr, ipv4ToInt(prefix), bits)) return true
  }
  return false
}

/**
 * Expand a full 128-bit IPv6 address to its canonical 32-hex-digit form.
 *
 * - Strips zone identifiers (`%...`) before parsing.
 * - Returns null for any input that cannot be parsed as a valid IPv6 address.
 *   Callers must treat null as blocked (fail-closed).
 */
function expandIpv6(ip: string): string | null {
  // Strip zone identifier (e.g. fe80::1%eth0 → fe80::1)
  const zoneIdx = ip.indexOf('%')
  const bare = zoneIdx !== -1 ? ip.slice(0, zoneIdx) : ip

  // Handle IPv4-mapped form: ::ffff:a.b.c.d
  const ipv4MappedMatch = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(bare)
  if (ipv4MappedMatch) {
    const octets = ipv4MappedMatch[1].split('.').map((o) => parseInt(o, 10))
    if (octets.length !== 4 || octets.some((o) => isNaN(o) || o > 255)) return null
    const hex1 = ((octets[0] << 8) | octets[1]).toString(16).padStart(4, '0')
    const hex2 = ((octets[2] << 8) | octets[3]).toString(16).padStart(4, '0')
    return `00000000000000000000ffff${hex1}${hex2}`
  }

  // Handle double-colon abbreviation
  const halves = bare.split('::')
  if (halves.length > 2) return null

  let groups: string[]
  if (halves.length === 2) {
    const left = halves[0] ? halves[0].split(':') : []
    const right = halves[1] ? halves[1].split(':') : []
    const fill = 8 - left.length - right.length
    if (fill < 0) return null
    groups = [...left, ...Array(fill).fill('0'), ...right]
  } else {
    groups = bare.split(':')
  }

  if (groups.length !== 8) return null

  const parts = groups.map((g) => {
    const n = parseInt(g, 16)
    if (isNaN(n) || n < 0 || n > 0xffff) return null
    return n.toString(16).padStart(4, '0')
  })

  if (parts.some((p) => p === null)) return null

  return (parts as string[]).join('').toLowerCase()
}

/**
 * Determine whether an IP address string (IPv4 or IPv6) is in a private /
 * reserved range that should be blocked for SSRF prevention.
 *
 * Covers:
 *   IPv4: 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16,
 *         169.254.0.0/16, 100.64.0.0/10, 0.0.0.0/8,
 *         224.0.0.0/4 (multicast), 240.0.0.0/4 (reserved)
 *   IPv6: ::, ::1, fc00::/7, fe80::/10, ff00::/8 (multicast),
 *         64:ff9b::/96 NAT64 with private embedded IPv4,
 *         and IPv4-mapped IPv6 (::ffff:0:0/96)
 *
 * Fail-closed: unrecognised / unparseable addresses are treated as private.
 */
export function isPrivateIp(addr: string): boolean {
  // ── IPv4 ────────────────────────────────────────────────────────────────
  // Match dotted-decimal notation (the regex is intentionally permissive so
  // isPrivateIpv4 can apply its own strict NaN → true (blocked) logic).
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(addr)) {
    return isPrivateIpv4(addr)
  }

  // ── Fail-closed: reject anything with a zone-id or other non-IPv4 form
  //    that expandIpv6 also cannot parse.
  // ── IPv6 ────────────────────────────────────────────────────────────────
  const expanded = expandIpv6(addr)
  if (expanded === null) return true // fail-closed

  // :: — unspecified address
  if (expanded === '0'.repeat(32)) return true

  // ::1 — loopback
  if (expanded === '00000000000000000000000000000001') return true

  // IPv4-mapped prefix: ::ffff:0:0/96
  if (expanded.startsWith('00000000000000000000ffff')) {
    const hex = expanded.slice(24)
    const a = parseInt(hex.slice(0, 2), 16)
    const b = parseInt(hex.slice(2, 4), 16)
    const c = parseInt(hex.slice(4, 6), 16)
    const d = parseInt(hex.slice(6, 8), 16)
    return isPrivateIpv4(`${a}.${b}.${c}.${d}`)
  }

  const firstByte = parseInt(expanded.slice(0, 2), 16)

  // fc00::/7 — unique local (fc00:: – fdff::)
  if ((firstByte & 0xfe) === 0xfc) return true

  // fe80::/10 — link-local
  const secondByte = parseInt(expanded.slice(2, 4), 16)
  if (firstByte === 0xfe && (secondByte & 0xc0) === 0x80) return true

  // ff00::/8 — IPv6 multicast
  if (firstByte === 0xff) return true

  // 64:ff9b::/96 — NAT64 well-known prefix
  // 96 bits = 12 bytes = 24 hex chars: 0064ff9b0000000000000000
  // The remaining 32 bits (8 hex chars) hold the embedded IPv4 address.
  if (expanded.startsWith('0064ff9b0000000000000000')) {
    // Extract the embedded IPv4 from the last 32 bits (8 hex chars)
    const hex = expanded.slice(24)
    const a = parseInt(hex.slice(0, 2), 16)
    const b = parseInt(hex.slice(2, 4), 16)
    const c = parseInt(hex.slice(4, 6), 16)
    const d = parseInt(hex.slice(6, 8), 16)
    return isPrivateIpv4(`${a}.${b}.${c}.${d}`)
  }

  return false
}

// ---------------------------------------------------------------------------
// Batch validation
// ---------------------------------------------------------------------------

/**
 * Validate a batch of URLs.
 * - Rejects if the batch is empty.
 * - Rejects if the batch exceeds 25 URLs.
 */
export function validateBatch(urls: string[]): ValidationResult {
  if (urls.length === 0) {
    return { valid: false, reason: 'Batch must contain at least one URL' }
  }
  if (urls.length > 25) {
    return {
      valid: false,
      reason: `Batch contains ${urls.length} URLs; maximum is 25`,
    }
  }
  return { valid: true }
}
