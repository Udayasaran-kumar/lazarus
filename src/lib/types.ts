/**
 * Shared types and interfaces for Lazarus.
 */

/** The four possible states for a checked link. */
export type StatusCategory = 'alive' | 'dead' | 'wounded' | 'unknown'

/** How dead/wounded links are rewritten in the output text. */
export type RewriteMode = 'replace' | 'append'

/** A single position in the input where a URL appears. */
export interface LinkOccurrence {
  /** Byte/character offset where the URL starts in the original input string. */
  offset: number
  /**
   * The full original URL span in the input (may include surrounding Markdown
   * syntax — only the URL part, stripped of trailing punctuation).
   */
}

/** A unique URL extracted from the input, with all positions it appears. */
export interface ExtractedLink {
  /** The normalised URL string. */
  url: string
  /** Human-readable label (link text, bookmark title, etc.), if available. */
  label?: string
  /** Every position in the original input where this URL appears. */
  occurrences: { offset: number }[]
}

/** Request body sent to the Vercel check function. */
export interface CheckRequest {
  urls: string[]
}

/** Per-URL result returned by the Vercel check function. */
export interface CheckResponse {
  url: string
  /** Raw HTTP status code, or null on network/DNS failure. */
  httpStatus: number | null
  /** URL after following redirects (may equal `url` if no redirect). */
  finalUrl: string
  /**
   * Machine-readable failure reason when `httpStatus` is null:
   * 'dns' | 'connection_refused' | 'timeout' | 'too_many_redirects' | 'ssrf_blocked' | 'invalid_url'
   */
  reason?: string
  /** Partial body HTML (up to 64 KB), present only when soft-fail detection was possible. */
  bodyHtml?: string
  /**
   * The server's own verdict. The server never returns page bodies, so it runs
   * soft-404 and redirect-to-home detection itself and reports 'wounded' here.
   */
  status?: StatusCategory
}

/** Response body of POST /api/check. */
export interface CheckBatchResponse {
  results: CheckResponse[]
}

/** Result from the soft-fail detector. */
export interface SoftFailResult {
  isSoftFail: boolean
  /** Human-readable explanation, present when isSoftFail is true. */
  reason?: string
}

/** Result from the Wayback Machine archive lookup. */
export interface ArchiveResult {
  snapshotUrl: string | null
  /** ISO 8601 date string (YYYY-MM-DD), or null if no snapshot found. */
  snapshotDate: string | null
}

/** Fully assembled result for one link, ready for display and export. */
export interface LinkResult {
  url: string
  label?: string
  status: StatusCategory
  httpStatus: number | null
  finalUrl: string
  reason?: string
  softFail?: SoftFailResult
  archive?: ArchiveResult
  occurrences: { offset: number }[]
}

/** Output of the rewrite operation. */
export interface RewriteResult {
  /** The rewritten input text with archive links substituted or appended. */
  output: string
  /** URLs for which no archive snapshot was available; left unchanged. */
  unresolved: string[]
}

/** One row in the CSV export. */
export interface CsvRow {
  url: string
  status: StatusCategory
  http_status: number | null
  final_url: string
  reason: string
  snapshot_url: string
  snapshot_date: string
  label: string
}
