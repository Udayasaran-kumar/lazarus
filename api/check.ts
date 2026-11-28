import type { VercelRequest, VercelResponse } from '@vercel/node'
import dns from 'dns/promises'
import net from 'net'
// fetch and its Response type come from undici, the same package as the Agent
// dispatcher. Node's global fetch bundles a different undici and rejects it.
import { fetch, type Response } from 'undici'

type LookupAddress = { address: string; family: number }
import { validateUrl, isPrivateIp, validateBatch } from './lib/validate.js'
import { createSsrfSafeAgent } from './lib/ssrf-dispatcher.js'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CheckRequestBody {
  urls: string[]
}

interface UrlCheckResult {
  url: string
  status: string
  httpStatus: number | null
  finalUrl: string
  reason?: string
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const DEPLOYED_HOST = process.env.VERCEL_URL ?? 'lazarus.vercel.app'
const USER_AGENT = `LazarusLinkChecker/1.0 (+https://${DEPLOYED_HOST})`
const TIMEOUT_MS = 8000
const MAX_BODY_BYTES = 64 * 1024 // 64 KB for soft-404 detection
const MAX_REDIRECTS = 5

/**
 * Module-level undici Agent whose connect.lookup hook validates every DNS
 * result before allowing a TCP connection (closes the DNS TOCTOU / rebinding
 * window at the socket layer).
 */
const ssrfSafeDispatcher = createSsrfSafeAgent()

// ---------------------------------------------------------------------------
// DNS pre-check: resolve hostname and reject private IPs
// ---------------------------------------------------------------------------

async function dnsPreCheck(hostname: string): Promise<{ blocked: boolean; reason?: string }> {
  let addresses: LookupAddress[]
  try {
    addresses = await dns.lookup(hostname, { all: true })
  } catch {
    return { blocked: true, reason: 'dns' }
  }

  if (addresses.length === 0) {
    return { blocked: true, reason: 'dns' }
  }

  for (const { address } of addresses) {
    if (isPrivateIp(address)) {
      return { blocked: true, reason: 'ssrf_blocked' }
    }
  }

  return { blocked: false }
}

// ---------------------------------------------------------------------------
// HTTP check with manual redirect loop
// ---------------------------------------------------------------------------

/** Extract scheme + hostname + port from a URL string. */
function getHostname(url: string): string | null {
  try {
    return new URL(url).hostname
  } catch {
    return null
  }
}

async function fetchWithTimeout(
  url: string,
  method: 'HEAD' | 'GET',
  signal: AbortSignal,
): Promise<Response> {
  return fetch(url, {
    method,
    redirect: 'manual', // we handle redirects ourselves
    headers: { 'User-Agent': USER_AGENT },
    signal,
    dispatcher: ssrfSafeDispatcher,
  })
}

async function checkUrl(originalUrl: string): Promise<UrlCheckResult> {
  // Layer 1: static URL validation
  const urlValidation = validateUrl(originalUrl)
  if (!urlValidation.valid) {
    return { url: originalUrl, status: 'dead', httpStatus: null, finalUrl: originalUrl, reason: 'invalid_url' }
  }

  let currentUrl = originalUrl
  let redirectCount = 0
  let finalUrl = originalUrl
  let lastHttpStatus: number | null = null
  let bodyHtml: string | null = null

  while (true) {
    // Layer 2: DNS pre-check for every hop
    const hostname = getHostname(currentUrl)
    if (!hostname) {
      return { url: originalUrl, status: 'dead', httpStatus: null, finalUrl: currentUrl, reason: 'invalid_url' }
    }

    const dnsResult = await dnsPreCheck(hostname)
    if (dnsResult.blocked) {
      return {
        url: originalUrl,
        status: 'dead',
        httpStatus: null,
        finalUrl: currentUrl,
        reason: dnsResult.reason ?? 'ssrf_blocked',
      }
    }

    // Send HEAD first; fall back to GET on 405/403/501
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    let response: Response

    try {
      response = await fetchWithTimeout(currentUrl, 'HEAD', controller.signal)
      clearTimeout(timer)

      if (response.status === 405 || response.status === 403 || response.status === 501) {
        // Retry with GET
        const controller2 = new AbortController()
        const timer2 = setTimeout(() => controller2.abort(), TIMEOUT_MS)
        try {
          response = await fetchWithTimeout(currentUrl, 'GET', controller2.signal)
          clearTimeout(timer2)

          // Read body for soft-404 detection (up to MAX_BODY_BYTES)
          if (response.body) {
            const reader = response.body.getReader()
            const chunks: Uint8Array[] = []
            let totalBytes = 0
            let done = false
            while (!done && totalBytes < MAX_BODY_BYTES) {
              const { value, done: d } = await reader.read()
              done = d
              if (value) {
                chunks.push(value)
                totalBytes += value.length
              }
            }
            reader.cancel().catch(() => undefined)
            const decoder = new TextDecoder()
            bodyHtml = chunks.map((c) => decoder.decode(c)).join('')
          }
        } catch (err: unknown) {
          clearTimeout(timer2)
          if ((err as Error).name === 'AbortError') {
            return { url: originalUrl, status: 'wounded', httpStatus: null, finalUrl: currentUrl, reason: 'timeout' }
          }
          console.error('[check] GET fetch error for %s:', currentUrl, err)
          const msg2 = (err as NodeJS.ErrnoException).message ?? ''
          const code2 = (err as NodeJS.ErrnoException).code ?? ''
          if (code2 === 'SSRF_BLOCKED' || msg2.toLowerCase().includes('ssrf')) {
            return { url: originalUrl, status: 'dead', httpStatus: null, finalUrl: currentUrl, reason: 'ssrf_blocked' }
          }
          return { url: originalUrl, status: 'dead', httpStatus: null, finalUrl: currentUrl, reason: 'connection_refused' }
        }
      }
    } catch (err: unknown) {
      clearTimeout(timer)
      if ((err as Error).name === 'AbortError') {
        return { url: originalUrl, status: 'wounded', httpStatus: null, finalUrl: currentUrl, reason: 'timeout' }
      }
      // SSRF block from undici dispatcher, DNS error, connection refused, etc.
      console.error('[check] HEAD fetch error for %s:', currentUrl, err)
      const msg = (err as NodeJS.ErrnoException).message ?? ''
      const code = (err as NodeJS.ErrnoException).code ?? ''
      if (code === 'SSRF_BLOCKED' || msg.toLowerCase().includes('ssrf')) {
        return { url: originalUrl, status: 'dead', httpStatus: null, finalUrl: currentUrl, reason: 'ssrf_blocked' }
      }
      const reason = msg.includes('ENOTFOUND') || msg.includes('EAI_AGAIN') ? 'dns' : 'connection_refused'
      return { url: originalUrl, status: 'dead', httpStatus: null, finalUrl: currentUrl, reason }
    }

    lastHttpStatus = response.status
    finalUrl = currentUrl

    // Handle redirects manually
    const isRedirect = response.status >= 300 && response.status < 400
    if (isRedirect) {
      if (redirectCount >= MAX_REDIRECTS) {
        return {
          url: originalUrl,
          status: 'wounded',
          httpStatus: lastHttpStatus,
          finalUrl: currentUrl,
          reason: 'too_many_redirects',
        }
      }

      const location = response.headers.get('Location')
      if (!location) {
        // No Location header — treat as final
        break
      }

      // Resolve relative redirects
      let nextUrl: string
      try {
        nextUrl = new URL(location, currentUrl).href
      } catch {
        return {
          url: originalUrl,
          status: 'dead',
          httpStatus: null,
          finalUrl: currentUrl,
          reason: 'invalid_url',
        }
      }

      // Validate the redirect target (Layer 1)
      const nextValidation = validateUrl(nextUrl)
      if (!nextValidation.valid) {
        return {
          url: originalUrl,
          status: 'dead',
          httpStatus: null,
          finalUrl: nextUrl,
          reason: 'invalid_url',
        }
      }

      currentUrl = nextUrl
      finalUrl = nextUrl
      redirectCount++
      continue
    }

    // Non-redirect — done
    break
  }

  // Build the sanitised result — never forward body or response headers.
  const status = classifyHttpStatus(lastHttpStatus, bodyHtml, originalUrl, finalUrl)
  return {
    url: originalUrl,
    status,
    httpStatus: lastHttpStatus,
    finalUrl,
    ...(bodyHtml !== null ? {} : {}), // body is NOT forwarded
  }
}

// ---------------------------------------------------------------------------
// Simple status classification (mirrors classify.ts but kept here to avoid
// importing browser-side code into a Node function)
// ---------------------------------------------------------------------------

function classifyHttpStatus(
  httpStatus: number | null,
  bodyHtml: string | null,
  originalUrl: string,
  finalUrl: string,
): string {
  if (httpStatus === null) return 'dead'
  if (httpStatus === 404 || httpStatus === 410) return 'dead'
  if (httpStatus >= 500 && httpStatus <= 599) return 'wounded'
  if (httpStatus >= 200 && httpStatus <= 299) {
    if (isSoftFail(originalUrl, finalUrl, bodyHtml)) return 'wounded'
    return 'alive'
  }
  return 'unknown'
}

/** Minimal soft-fail heuristic — the browser does the full check. */
function isSoftFail(originalUrl: string, finalUrl: string, bodyHtml: string | null): boolean {
  // Redirect to homepage
  try {
    const orig = new URL(originalUrl)
    const fin = new URL(finalUrl)
    const origDepth = orig.pathname.split('/').filter(Boolean).length
    const finPath = fin.pathname
    if (origDepth >= 2 && (finPath === '/' || finPath === '' || finPath === '/index.html' || finPath === '/home' || finPath === '/home/')) {
      return true
    }
  } catch {
    // ignore
  }

  if (bodyHtml === null) return false

  const lower = bodyHtml.toLowerCase()
  const keywords = ['page not found', "doesn't exist", 'does not exist', 'no longer available', 'has been removed']
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(bodyHtml)
  const title = titleMatch ? titleMatch[1].toLowerCase() : ''
  for (const kw of keywords) {
    if (title.includes(kw) || lower.includes(`<h1${kw}`) || lower.includes(`>404<`)) return true
  }
  return false
}

// ---------------------------------------------------------------------------
// Vercel handler
// ---------------------------------------------------------------------------

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  const body = req.body as CheckRequestBody | undefined
  if (!body || !Array.isArray(body.urls)) {
    res.status(400).json({ error: 'Request body must be JSON with a "urls" array' })
    return
  }

  const batchValidation = validateBatch(body.urls)
  if (!batchValidation.valid) {
    res.status(400).json({ error: batchValidation.reason ?? 'Invalid batch' })
    return
  }

  // Validate each URL structurally before any network activity
  for (const url of body.urls) {
    if (typeof url !== 'string') {
      res.status(400).json({ error: 'Each URL must be a string' })
      return
    }
    const v = validateUrl(url)
    if (!v.valid) {
      res.status(400).json({ error: `Invalid URL "${net.isIP(url) ? '[ip]' : url}": ${v.reason}` })
      return
    }
  }

  // Check all URLs in parallel (batch size ≤ 25, so uncapped here)
  const results = await Promise.all(body.urls.map(checkUrl))

  // Return only the sanitised fields — never forward response bodies or headers
  const sanitised = results.map(({ url, status, httpStatus, finalUrl, reason }) => ({
    url,
    status,
    httpStatus,
    finalUrl,
    ...(reason !== undefined ? { reason } : {}),
  }))

  res.status(200).json({ results: sanitised })
}
