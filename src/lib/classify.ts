import type { CheckResponse, SoftFailResult, StatusCategory } from './types'

/**
 * Classify a checked link into one of the four status categories.
 *
 * Decision table:
 * - null httpStatus + reason 'dns' | 'connection_refused' | 'ssrf_blocked' | 'invalid_url' → dead
 * - null httpStatus + reason 'timeout' | 'too_many_redirects' → wounded
 * - null httpStatus + anything else → unknown
 * - HTTP 404 | 410 → dead
 * - HTTP 5xx → wounded
 * - HTTP 2xx + isSoftFail → wounded
 * - HTTP 2xx → alive
 * - everything else → unknown
 */
export function classifyStatus(
  check: CheckResponse,
  softFail?: SoftFailResult,
): StatusCategory {
  const { httpStatus, reason } = check

  // Network/DNS failures — no HTTP status
  if (httpStatus === null) {
    if (reason === 'dns' || reason === 'connection_refused' || reason === 'ssrf_blocked' || reason === 'invalid_url') {
      return 'dead'
    }
    if (reason === 'timeout' || reason === 'too_many_redirects') {
      return 'wounded'
    }
    return 'unknown'
  }

  // HTTP 404 / 410 — explicitly gone
  if (httpStatus === 404 || httpStatus === 410) {
    return 'dead'
  }

  // HTTP 5xx — server error, transient or permanent
  if (httpStatus >= 500 && httpStatus <= 599) {
    return 'wounded'
  }

  // HTTP 2xx — potentially alive, unless soft-fail detected
  if (httpStatus >= 200 && httpStatus <= 299) {
    if (softFail?.isSoftFail) return 'wounded'
    return 'alive'
  }

  // Everything else (1xx, 3xx, 4xx other than 404/410) — cannot determine
  return 'unknown'
}
