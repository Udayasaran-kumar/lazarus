/**
 * Tests for the SSRF-safe undici dispatcher (DNS rebinding prevention).
 *
 * The dispatcher's connect.lookup hook must:
 *   1. Resolve the hostname via dns.lookup (not rely on a second OS resolution).
 *   2. Reject any private address.
 *   3. Callback with ONLY the validated address so no second OS DNS call occurs.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import dns from 'dns/promises'

// We test the hook factory directly to avoid needing a live HTTP server.
import { createSsrfSafeLookup } from './ssrf-dispatcher'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  addresses: { address: string; family: number }[],
) => void

function callHook(
  lookup: ReturnType<typeof createSsrfSafeLookup>,
  hostname: string,
): Promise<{ address: string; family: number }[]> {
  return new Promise((resolve, reject) => {
    const cb: LookupCallback = (err, addresses) => {
      if (err) reject(err)
      else resolve(addresses)
    }
    // Pass a minimal LookupAllOptions compatible object
    lookup(hostname, { all: true }, cb)
  })
}

// ---------------------------------------------------------------------------
// DNS rebinding: callback receives the pre-resolved address, not hostname
// ---------------------------------------------------------------------------

describe('createSsrfSafeLookup — DNS rebinding prevention', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('resolves once and passes the validated IP to the callback (not the hostname)', async () => {
    // Arrange: dns.lookup returns a single public IP
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }] as never)
    const lookup = createSsrfSafeLookup()

    // Act
    const resolved = await callHook(lookup, 'example.com')

    // Assert: callback receives the IP, not the hostname
    expect(resolved).toHaveLength(1)
    expect(resolved[0].address).toBe('93.184.216.34')
    expect(resolved[0].family).toBe(4)

    // dns.lookup was called exactly once — no second resolution possible
    expect(dns.lookup).toHaveBeenCalledOnce()
    expect(dns.lookup).toHaveBeenCalledWith('example.com', { all: true })
  })

  it('rejects when the resolved address is private (DNS rebinding scenario)', async () => {
    // Simulate a DNS rebinding attack: first check would see the public IP,
    // but here the lookup returns a private IP (what a malicious DNS would serve
    // at connection time). The hook must refuse.
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '192.168.1.1', family: 4 }] as never)
    const lookup = createSsrfSafeLookup()

    await expect(callHook(lookup, 'rebind.example.com')).rejects.toThrow(/ssrf/i)
  })

  it('rejects loopback 127.0.0.1', async () => {
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '127.0.0.1', family: 4 }] as never)
    const lookup = createSsrfSafeLookup()
    await expect(callHook(lookup, 'localhost')).rejects.toThrow()
  })

  it('rejects ::1 (IPv6 loopback)', async () => {
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '::1', family: 6 }] as never)
    const lookup = createSsrfSafeLookup()
    await expect(callHook(lookup, 'localhost')).rejects.toThrow()
  })

  it('rejects fe80::1%eth0 (zone-ID link-local via DNS)', async () => {
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: 'fe80::1%eth0', family: 6 }] as never)
    const lookup = createSsrfSafeLookup()
    await expect(callHook(lookup, 'rebind.internal')).rejects.toThrow()
  })

  it('rejects when ALL addresses are private (mixed response)', async () => {
    vi.spyOn(dns, 'lookup').mockResolvedValue([
      { address: '10.0.0.1', family: 4 },
      { address: '172.16.0.1', family: 4 },
    ] as never)
    const lookup = createSsrfSafeLookup()
    await expect(callHook(lookup, 'internal.corp')).rejects.toThrow()
  })

  it('rejects when ANY address is private (mixed public+private response)', async () => {
    // A response mixing public and private must be fully rejected to prevent
    // the OS from choosing the private address.
    vi.spyOn(dns, 'lookup').mockResolvedValue([
      { address: '8.8.8.8', family: 4 },
      { address: '10.0.0.1', family: 4 },
    ] as never)
    const lookup = createSsrfSafeLookup()
    await expect(callHook(lookup, 'mixed.example.com')).rejects.toThrow()
  })

  it('rejects when DNS lookup fails', async () => {
    vi.spyOn(dns, 'lookup').mockRejectedValue(new Error('ENOTFOUND'))
    const lookup = createSsrfSafeLookup()
    await expect(callHook(lookup, 'nonexistent.example.com')).rejects.toThrow()
  })

  it('allows a public IPv6 address', async () => {
    vi.spyOn(dns, 'lookup').mockResolvedValue([{ address: '2001:4860:4860::8888', family: 6 }] as never)
    const lookup = createSsrfSafeLookup()
    const resolved = await callHook(lookup, 'dns.google')
    expect(resolved[0].address).toBe('2001:4860:4860::8888')
  })
})
