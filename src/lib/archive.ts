import type { ArchiveResult } from './types'

// ---------------------------------------------------------------------------
// Concurrency semaphore — at most 4 Wayback requests in flight at any time.
// ---------------------------------------------------------------------------

let inFlight = 0
const MAX_CONCURRENT = 4
const waitQueue: Array<() => void> = []

function acquire(): Promise<void> {
  if (inFlight < MAX_CONCURRENT) {
    inFlight++
    return Promise.resolve()
  }
  return new Promise<void>((resolve) => {
    waitQueue.push(resolve)
  })
}

function release(): void {
  const next = waitQueue.shift()
  if (next) {
    next()
  } else {
    inFlight--
  }
}

// ---------------------------------------------------------------------------
// 429 back-off — when the Wayback Machine rate-limits us, pause everything.
// ---------------------------------------------------------------------------

let pausePromise: Promise<void> | null = null

function setPause(seconds: number): void {
  if (pausePromise !== null) return // already pausing
  pausePromise = new Promise<void>((resolve) => {
    setTimeout(() => {
      pausePromise = null
      resolve()
    }, seconds * 1000)
  })
}

/** Reset module-level state (for use in tests only). */
export function _resetState(): void {
  inFlight = 0
  waitQueue.length = 0
  pausePromise = null
}

async function waitForPause(): Promise<void> {
  while (pausePromise !== null) {
    await pausePromise
  }
}

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

/** Return today − 1 year as YYYYMMDD. */
function defaultTimestamp(): string {
  const d = new Date()
  d.setFullYear(d.getFullYear() - 1)
  const yyyy = d.getFullYear().toString()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}${mm}${dd}`
}

/** Convert a 14-digit Wayback timestamp (YYYYMMDDHHMMSS) to ISO date YYYY-MM-DD. */
function tsToIsoDate(ts: string): string {
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`
}

// ---------------------------------------------------------------------------
// Low-level fetch wrapper with 429 retry
// ---------------------------------------------------------------------------

/** Fetch a URL, waiting and retrying once on HTTP 429. Returns null on error. */
async function fetchWithRetry(apiUrl: string): Promise<Response | null> {
  let response: Response
  try {
    response = await fetch(apiUrl)
  } catch {
    return null
  }

  if (response.status === 429) {
    const retryAfter = response.headers.get('Retry-After')
    const wait = retryAfter
      ? Math.min(Math.max(parseInt(retryAfter, 10), 1), 60)
      : 10
    setPause(wait)
    await waitForPause()

    // Retry once after the back-off
    try {
      response = await fetch(apiUrl)
    } catch {
      return null
    }
  }

  return response
}

// ---------------------------------------------------------------------------
// Wayback Availability API
// ---------------------------------------------------------------------------

interface AvailabilitySnapshot {
  available: boolean
  url: string
  timestamp: string
  status: string
}

interface AvailabilityResponse {
  archived_snapshots: {
    closest?: AvailabilitySnapshot
  }
}

/** Ensure a Wayback snapshot URL uses https://. */
function toHttps(snapshotUrl: string): string {
  if (snapshotUrl.startsWith('http://')) {
    return 'https://' + snapshotUrl.slice('http://'.length)
  }
  return snapshotUrl
}

async function fetchAvailability(url: string, timestamp: string): Promise<ArchiveResult | null> {
  const apiUrl =
    `https://archive.org/wayback/available?url=${encodeURIComponent(url)}` +
    `&timestamp=${timestamp}`

  const response = await fetchWithRetry(apiUrl)
  if (!response || !response.ok) return null

  try {
    const data = (await response.json()) as AvailabilityResponse
    const closest = data.archived_snapshots?.closest
    if (!closest?.available || !closest.url) return null

    const snapshotDate = tsToIsoDate(closest.timestamp)
    return { snapshotUrl: toHttps(closest.url), snapshotDate }
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Wayback CDX API
// ---------------------------------------------------------------------------

async function fetchCdx(url: string): Promise<ArchiveResult | null> {
  const apiUrl =
    `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(url)}` +
    `&output=json&filter=statuscode:200&limit=-5`

  const response = await fetchWithRetry(apiUrl)
  if (!response || !response.ok) return null

  try {
    const rows = (await response.json()) as string[][]
    // rows[0] is the header row; take the last data row
    if (rows.length < 2) return null
    const lastRow = rows[rows.length - 1]
    // CDX columns: urlkey, timestamp, original, mimetype, statuscode, digest, length
    const timestamp = lastRow[1]
    const originalUrl = lastRow[2]
    if (!timestamp || timestamp.length < 8) return null

    const snapshotUrl = toHttps(`https://web.archive.org/web/${timestamp}/${originalUrl}`)
    const snapshotDate = tsToIsoDate(timestamp)
    return { snapshotUrl, snapshotDate }
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Look up the closest Wayback Machine snapshot for `url`.
 *
 * @param url   The URL to look up.
 * @param hint  Optional YYYYMMDD timestamp hint (defaults to one year ago).
 */
export async function lookupArchive(url: string, hint?: string): Promise<ArchiveResult> {
  const timestamp = hint ?? defaultTimestamp()

  await acquire()
  try {
    await waitForPause()

    // Step 1: Availability API
    const availability = await fetchAvailability(url, timestamp)
    if (availability !== null) {
      return availability
    }

    // Step 2: CDX fallback
    const cdx = await fetchCdx(url)
    if (cdx !== null) {
      return cdx
    }

    // Step 3: Nothing found
    return { snapshotUrl: null, snapshotDate: null }
  } finally {
    release()
  }
}
