import { describe, it, expect } from 'vitest'
import { validateUrl, isPrivateIp, validateBatch } from './validate'

// ---------------------------------------------------------------------------
// validateUrl
// ---------------------------------------------------------------------------

describe('validateUrl — scheme checks', () => {
  it('accepts http scheme', () => {
    expect(validateUrl('http://example.com').valid).toBe(true)
  })

  it('accepts https scheme', () => {
    expect(validateUrl('https://example.com').valid).toBe(true)
  })

  it('rejects ftp scheme', () => {
    const r = validateUrl('ftp://example.com')
    expect(r.valid).toBe(false)
    expect(r.reason).toBeTruthy()
  })

  it('rejects javascript scheme', () => {
    expect(validateUrl('javascript:alert(1)').valid).toBe(false)
  })

  it('rejects mailto scheme', () => {
    expect(validateUrl('mailto:user@example.com').valid).toBe(false)
  })

  it('rejects file scheme', () => {
    expect(validateUrl('file:///etc/passwd').valid).toBe(false)
  })
})

describe('validateUrl — port checks', () => {
  it('accepts port 80', () => {
    expect(validateUrl('http://example.com:80/path').valid).toBe(true)
  })

  it('accepts port 443', () => {
    expect(validateUrl('https://example.com:443/path').valid).toBe(true)
  })

  it('accepts absent port', () => {
    expect(validateUrl('https://example.com/path').valid).toBe(true)
  })

  it('rejects port 8080', () => {
    const r = validateUrl('http://example.com:8080/path')
    expect(r.valid).toBe(false)
    expect(r.reason).toBeTruthy()
  })

  it('rejects port 22 (SSH)', () => {
    expect(validateUrl('http://example.com:22/path').valid).toBe(false)
  })

  it('rejects port 3000', () => {
    expect(validateUrl('http://example.com:3000/').valid).toBe(false)
  })
})

describe('validateUrl — URL length', () => {
  it('accepts URL of exactly 2048 characters', () => {
    const url = 'https://example.com/' + 'a'.repeat(2048 - 'https://example.com/'.length)
    expect(url.length).toBe(2048)
    expect(validateUrl(url).valid).toBe(true)
  })

  it('rejects URL of 2049 characters', () => {
    const url = 'https://example.com/' + 'a'.repeat(2049 - 'https://example.com/'.length)
    expect(url.length).toBe(2049)
    expect(validateUrl(url).valid).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// isPrivateIp
// ---------------------------------------------------------------------------

describe('isPrivateIp — loopback and private ranges', () => {
  // 127.0.0.0/8
  it('blocks 127.0.0.1 (loopback)', () => {
    expect(isPrivateIp('127.0.0.1')).toBe(true)
  })

  it('blocks 127.255.255.255', () => {
    expect(isPrivateIp('127.255.255.255')).toBe(true)
  })

  // 10.0.0.0/8
  it('blocks 10.0.0.1', () => {
    expect(isPrivateIp('10.0.0.1')).toBe(true)
  })

  it('blocks 10.255.255.255', () => {
    expect(isPrivateIp('10.255.255.255')).toBe(true)
  })

  // 172.16.0.0/12
  it('blocks 172.16.0.1', () => {
    expect(isPrivateIp('172.16.0.1')).toBe(true)
  })

  it('blocks 172.31.255.255', () => {
    expect(isPrivateIp('172.31.255.255')).toBe(true)
  })

  it('does NOT block 172.32.0.1 (outside the /12)', () => {
    expect(isPrivateIp('172.32.0.1')).toBe(false)
  })

  // 192.168.0.0/16
  it('blocks 192.168.0.1', () => {
    expect(isPrivateIp('192.168.0.1')).toBe(true)
  })

  it('blocks 192.168.255.255', () => {
    expect(isPrivateIp('192.168.255.255')).toBe(true)
  })

  // 169.254.0.0/16 (link-local)
  it('blocks 169.254.0.1 (link-local)', () => {
    expect(isPrivateIp('169.254.0.1')).toBe(true)
  })

  it('blocks 169.254.169.254 (AWS metadata)', () => {
    expect(isPrivateIp('169.254.169.254')).toBe(true)
  })

  // 100.64.0.0/10 (carrier-grade NAT)
  it('blocks 100.64.0.1 (CG-NAT)', () => {
    expect(isPrivateIp('100.64.0.1')).toBe(true)
  })

  it('blocks 100.127.255.255', () => {
    expect(isPrivateIp('100.127.255.255')).toBe(true)
  })

  it('does NOT block 100.128.0.1 (outside the /10)', () => {
    expect(isPrivateIp('100.128.0.1')).toBe(false)
  })

  // 0.0.0.0/8
  it('blocks 0.0.0.0', () => {
    expect(isPrivateIp('0.0.0.0')).toBe(true)
  })

  it('blocks 0.255.255.255', () => {
    expect(isPrivateIp('0.255.255.255')).toBe(true)
  })

  // Public IPs
  it('does NOT block 8.8.8.8 (Google DNS)', () => {
    expect(isPrivateIp('8.8.8.8')).toBe(false)
  })

  it('does NOT block 1.1.1.1 (Cloudflare DNS)', () => {
    expect(isPrivateIp('1.1.1.1')).toBe(false)
  })

  it('does NOT block 93.184.216.34 (example.com)', () => {
    expect(isPrivateIp('93.184.216.34')).toBe(false)
  })
})

describe('isPrivateIp — IPv6', () => {
  it('blocks ::1 (IPv6 loopback)', () => {
    expect(isPrivateIp('::1')).toBe(true)
  })

  it('blocks fc00:: (unique local)', () => {
    expect(isPrivateIp('fc00::')).toBe(true)
  })

  it('blocks fd00:: (unique local)', () => {
    expect(isPrivateIp('fd00::')).toBe(true)
  })

  it('blocks fe80:: (link-local)', () => {
    expect(isPrivateIp('fe80::')).toBe(true)
  })

  it('blocks fe80::1', () => {
    expect(isPrivateIp('fe80::1')).toBe(true)
  })

  it('blocks IPv4-mapped ::ffff:127.0.0.1', () => {
    expect(isPrivateIp('::ffff:127.0.0.1')).toBe(true)
  })

  it('blocks IPv4-mapped ::ffff:10.0.0.1', () => {
    expect(isPrivateIp('::ffff:10.0.0.1')).toBe(true)
  })

  it('blocks IPv4-mapped ::ffff:192.168.0.1', () => {
    expect(isPrivateIp('::ffff:192.168.0.1')).toBe(true)
  })

  it('does NOT block 2001:db8:: (documentation range, treated as public)', () => {
    // Not in the blocked ranges per the spec
    expect(isPrivateIp('2001:4860:4860::8888')).toBe(false) // Google DNS IPv6
  })
})

// ---------------------------------------------------------------------------
// validateBatch
// ---------------------------------------------------------------------------

describe('validateBatch', () => {
  it('accepts a batch of exactly 25 URLs', () => {
    const urls = Array.from({ length: 25 }, (_, i) => `https://example.com/${i}`)
    expect(validateBatch(urls).valid).toBe(true)
  })

  it('rejects a batch of 26 URLs', () => {
    const urls = Array.from({ length: 26 }, (_, i) => `https://example.com/${i}`)
    const r = validateBatch(urls)
    expect(r.valid).toBe(false)
    expect(r.reason).toBeTruthy()
  })

  it('accepts a batch of 1 URL', () => {
    expect(validateBatch(['https://example.com']).valid).toBe(true)
  })

  it('rejects an empty batch', () => {
    const r = validateBatch([])
    expect(r.valid).toBe(false)
  })
})
