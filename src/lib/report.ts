import type { LinkResult } from './types'

/** Column order as defined in the spec. */
const COLUMNS = [
  'url',
  'status',
  'http_status',
  'final_url',
  'reason',
  'snapshot_url',
  'snapshot_date',
  'label',
] as const

type ColumnName = (typeof COLUMNS)[number]

/**
 * RFC 4180 — quote a single CSV field if it contains commas, double-quotes,
 * or newlines; escape embedded double-quotes as `""`.
 */
function quoteField(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

/**
 * Build a CSV row string from an ordered array of values.
 * Uses CRLF line ending (the caller appends it after the row).
 */
function buildRow(values: string[]): string {
  return values.map(quoteField).join(',')
}

/**
 * Extract the value for a given column from a `LinkResult`.
 */
function getField(link: LinkResult, col: ColumnName): string {
  switch (col) {
    case 'url':
      return link.url
    case 'status':
      return link.status
    case 'http_status':
      return link.httpStatus !== null ? String(link.httpStatus) : ''
    case 'final_url':
      return link.finalUrl ?? ''
    case 'reason':
      return link.reason ?? link.softFail?.reason ?? ''
    case 'snapshot_url':
      return link.archive?.snapshotUrl ?? ''
    case 'snapshot_date':
      return link.archive?.snapshotDate ?? ''
    case 'label':
      return link.label ?? ''
  }
}

/**
 * Generate a RFC 4180 CSV string for a list of link results.
 *
 * Column order: url, status, http_status, final_url, reason,
 *               snapshot_url, snapshot_date, label
 *
 * Uses `\r\n` line endings throughout. Returns only the CSV string;
 * the download trigger is the caller's responsibility.
 */
export function generateCsv(links: LinkResult[]): string {
  const lines: string[] = [buildRow([...COLUMNS])]

  for (const link of links) {
    const row = COLUMNS.map((col) => getField(link, col))
    lines.push(buildRow(row))
  }

  return lines.join('\r\n') + '\r\n'
}
