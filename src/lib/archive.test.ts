import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Stub global fetch before importing the module so the module's import-time
// code also sees the mock.
const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

// Dynamic import so we can also grab the test-only reset helper.
const archiveModule = await import('./archive')
const { lookupArchive, _resetState } = archiveModule

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function availabilityHit(url: string, timestamp: string): Response {
  return new Response(
    JSON.stringify({
      archived_snapshots: {
        closest: {
          available: true,
          url: `https://web.archive.org/web/${timestamp}/${url}`,
          timestamp,
          status: '200',
        },
      },
    }),
    { status: 200 },
  )
}

function availabilityMiss(): Response {
  return new Response(
    JSON.stringify({ archived_snapshots: {} }),
    { status: 200 },
  )
}

function cdxHit(url: string, timestamp: string): Response {
  return new Response(
    JSON.stringify([
      ['urlkey', 'timestamp', 'original', 'mimetype', 'statuscode', 'digest', 'length'],
      ['com,example)/', timestamp, url, 'text/html', '200', 'SHA1:abc', '1234'],
    ]),
    { status: 200 },
  )
}

function cdxMiss(): Response {
  return new Response(JSON.stringify([]), { status: 200 })
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('lookupArchive', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    _resetState()
  })

  afterEach(() => {
    vi.useRealTimers()
    _resetState()
  })

  it('returns snapshot from Availability API when it succeeds', async () => {
    mockFetch.mockResolvedValueOnce(availabilityHit('https://example.com/page', '20190312000000'))

    const result = await lookupArchive('https://example.com/page')

    expect(result.snapshotUrl).toBe('https://web.archive.org/web/20190312000000/https://example.com/page')
    expect(result.snapshotDate).toBe('2019-03-12')
  })

  it('does not call CDX when Availability API succeeds', async () => {
    mockFetch.mockResolvedValueOnce(availabilityHit('https://example.com/page', '20190312000000'))

    await lookupArchive('https://example.com/page')

    // Only one fetch call (to the Availability API)
    expect(mockFetch).toHaveBeenCalledTimes(1)
    const calledUrl: string = mockFetch.mock.calls[0][0] as string
    expect(calledUrl).toContain('archive.org/wayback/available')
    expect(calledUrl).not.toContain('cdx/search')
  })

  it('falls back to CDX when Availability API finds no snapshot', async () => {
    mockFetch
      .mockResolvedValueOnce(availabilityMiss())
      .mockResolvedValueOnce(cdxHit('https://example.com/page', '20150601120000'))

    const result = await lookupArchive('https://example.com/page')

    expect(result.snapshotUrl).toContain('web.archive.org/web/20150601120000')
    expect(result.snapshotDate).toBe('2015-06-01')
    expect(mockFetch).toHaveBeenCalledTimes(2)
    const cdxCall: string = mockFetch.mock.calls[1][0] as string
    expect(cdxCall).toContain('cdx/search')
  })

  it('returns null snapshot when both Availability and CDX fail', async () => {
    mockFetch
      .mockResolvedValueOnce(availabilityMiss())
      .mockResolvedValueOnce(cdxMiss())

    const result = await lookupArchive('https://example.com/page')

    expect(result.snapshotUrl).toBeNull()
    expect(result.snapshotDate).toBeNull()
  })

  it('defaults timestamp to approximately one year before current date', async () => {
    mockFetch.mockResolvedValueOnce(availabilityMiss()).mockResolvedValueOnce(cdxMiss())

    await lookupArchive('https://example.com')

    const calledUrl: string = mockFetch.mock.calls[0][0] as string
    const match = /timestamp=(\d{8})/.exec(calledUrl)
    expect(match).not.toBeNull()

    const ts = match![1]
    const year = parseInt(ts.slice(0, 4), 10)
    const currentYear = new Date().getFullYear()
    expect(year).toBeGreaterThanOrEqual(currentYear - 2)
    expect(year).toBeLessThanOrEqual(currentYear)
  })

  it('uses provided hint timestamp in the Availability URL', async () => {
    mockFetch.mockResolvedValueOnce(availabilityMiss()).mockResolvedValueOnce(cdxMiss())

    await lookupArchive('https://example.com', '20201231')

    const calledUrl: string = mockFetch.mock.calls[0][0] as string
    expect(calledUrl).toContain('timestamp=20201231')
  })

  it('handles HTTP 429 with Retry-After: 5 by waiting 5 s then retrying', async () => {
    vi.useFakeTimers()

    // First call: 429 with Retry-After: 5; second call: success
    mockFetch
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '5' } }))
      .mockResolvedValueOnce(availabilityHit('https://example.com', '20200101000000'))

    const promise = lookupArchive('https://example.com')

    // The module sets a 5-second pause; advance past it so the retry fires.
    await vi.advanceTimersByTimeAsync(5000)
    const result = await promise

    expect(result.snapshotUrl).not.toBeNull()
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it('waits 10 seconds on HTTP 429 without Retry-After header', async () => {
    vi.useFakeTimers()

    mockFetch
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(availabilityHit('https://example.com', '20200101000000'))

    const promise = lookupArchive('https://example.com')
    await vi.advanceTimersByTimeAsync(10000)
    const result = await promise

    expect(result.snapshotUrl).not.toBeNull()
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it('parses 14-digit CDX timestamp to ISO date correctly', async () => {
    // Timestamp: 20031104000000 → 2003-11-04
    mockFetch
      .mockResolvedValueOnce(availabilityMiss())
      .mockResolvedValueOnce(cdxHit('https://example.com', '20031104000000'))

    const result = await lookupArchive('https://example.com')

    expect(result.snapshotDate).toBe('2003-11-04')
  })

  it('returns null snapshot when Availability API throws a network error', async () => {
    mockFetch
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce(cdxMiss())

    const result = await lookupArchive('https://example.com')

    expect(result.snapshotUrl).toBeNull()
    expect(result.snapshotDate).toBeNull()
  })

  it('normalises http:// snapshot URLs to https:// from Availability API', async () => {
    // The Wayback Availability API sometimes returns http:// snapshot URLs.
    // Lazarus should always return https://.
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          archived_snapshots: {
            closest: {
              available: true,
              url: 'http://web.archive.org/web/20100301000000/http://example.com/',
              timestamp: '20100301000000',
              status: '200',
            },
          },
        }),
        { status: 200 },
      ),
    )

    const result = await lookupArchive('http://example.com/')

    expect(result.snapshotUrl).toBe('https://web.archive.org/web/20100301000000/http://example.com/')
    expect(result.snapshotUrl).not.toMatch(/^http:\/\//)
  })
})
