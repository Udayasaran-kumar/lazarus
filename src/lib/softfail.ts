import type { SoftFailResult } from './types'

/** Keywords that indicate a soft-404 / "page not found" response. */
const SOFT_FAIL_KEYWORDS = [
  'page not found',
  'doesn\'t exist',
  "doesn't exist",
  'does not exist',
  'no longer available',
  'has been removed',
  'could not be found',
  'not be found',
  '404',
]

/** Home-page-equivalent paths that indicate a redirect-to-homepage. */
const HOMEPAGE_PATHS = new Set(['/', '/index.html', '/home', '/home/'])

/**
 * Count the number of path segments in a URL path (excluding empty strings).
 * e.g. "/articles/2019/post" → 3
 */
function pathDepth(urlStr: string): number {
  try {
    const u = new URL(urlStr)
    return u.pathname.split('/').filter(Boolean).length
  } catch {
    return 0
  }
}

/**
 * Detect whether a 2xx response is actually a "soft 404" or similar failure.
 *
 * @param originalUrl  The URL that was originally requested.
 * @param finalUrl     The URL after following redirects (may equal originalUrl).
 * @param bodyHtml     Up to 64 KB of response HTML, or null if not available.
 * @param contentType  The Content-Type header value.
 */
export function detectSoftFail(
  originalUrl: string,
  finalUrl: string,
  bodyHtml: string | null,
  _contentType: string,
): SoftFailResult {
  // Check 1: Body keyword scan (only when body is available)
  if (bodyHtml !== null) {
    const lower = bodyHtml.toLowerCase()

    // Extract text from <title>
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(bodyHtml)
    const titleText = titleMatch ? titleMatch[1].toLowerCase() : ''

    // Extract text from first <h1> and <h2>
    const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(bodyHtml)
    const h2Match = /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(bodyHtml)
    const h1Text = h1Match ? h1Match[1].replace(/<[^>]+>/g, '').toLowerCase() : ''
    const h2Text = h2Match ? h2Match[1].replace(/<[^>]+>/g, '').toLowerCase() : ''

    const scanTargets = [titleText, h1Text, h2Text]

    for (const keyword of SOFT_FAIL_KEYWORDS) {
      for (const target of scanTargets) {
        if (target.includes(keyword)) {
          return { isSoftFail: true, reason: `Keyword "${keyword}" found in page content` }
        }
      }
    }

    // Also scan broader body for 404 patterns as a fallback
    void lower // suppress unused warning — not scanning full body to avoid false positives
  }

  // Check 2: Redirect to homepage
  // Only flag if the original URL path had depth ≥ 2
  const originalDepth = pathDepth(originalUrl)
  if (originalDepth >= 2) {
    try {
      const finalParsed = new URL(finalUrl)
      const finalPath = finalParsed.pathname
      if (HOMEPAGE_PATHS.has(finalPath) || finalPath === '') {
        return { isSoftFail: true, reason: `Redirected to homepage (${finalUrl}) from deep path` }
      }
    } catch {
      // invalid URL — skip
    }
  }

  // Check 3: Cross-domain redirect to shallower path
  try {
    const origParsed = new URL(originalUrl)
    const finalParsed = new URL(finalUrl)
    const isCrossDomain = origParsed.hostname !== finalParsed.hostname
    if (isCrossDomain) {
      const origDepth = pathDepth(originalUrl)
      const finDepth = pathDepth(finalUrl)
      if (finDepth < origDepth) {
        return {
          isSoftFail: true,
          reason: `Cross-domain redirect to shallower path: ${originalUrl} → ${finalUrl}`,
        }
      }
    }
  } catch {
    // invalid URL — skip
  }

  return { isSoftFail: false }
}
