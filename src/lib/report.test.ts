import { describe, it, expect } from 'vitest'
import { generateCsv } from './report'
import type { LinkResult } from './types'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const HEADERS = 'url,status,http_status,final_url,reason,snapshot_url,snapshot_date,label'

function parseRfc4180(csv: string): string[][] {
  // A minimal RFC 4180 parser for test validation.
  const rows: string[][] = []
  // Split on CRLF (the last row may or may not have a trailing CRLF)
  const lines = csv.split('\r\n').filter((l) => l !== '')
  for (const line of lines) {
    const fields: string[] = []
    let i = 0
    while (i <= line.length) {
      if (i === line.length) {
        // Trailing comma means empty last field — handled below; just break
        break
      }
      if (line[i] === '"') {
        // Quoted field
        let field = ''
        i++ // skip opening quote
        while (i < line.length) {
          if (line[i] === '"' && line[i + 1] === '"') {
            field += '"'
            i += 2
          } else if (line[i] === '"') {
            i++ // skip closing quote
            break
          } else {
            field += line[i]
            i++
          }
        }
        fields.push(field)
        if (i < line.length && line[i] === ',') i++ // skip comma after field
      } else {
        // Unquoted field — read until next comma
        const comma = line.indexOf(',', i)
        if (comma === -1) {
          fields.push(line.slice(i))
          i = line.length
        } else {
          fields.push(line.slice(i, comma))
          i = comma + 1
          // If comma was the last character, there's a trailing empty field
          if (i === line.length) {
            fields.push('')
          }
        }
      }
    }
    rows.push(fields)
  }
  return rows
}

function makeLink(overrides: Partial<LinkResult> = {}): LinkResult {
  return {
    url: 'https://example.com',
    status: 'alive',
    httpStatus: 200,
    finalUrl: 'https://example.com',
    reason: '',
    occurrences: [{ offset: 0 }],
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('generateCsv', () => {
  it('produces header row as the first line', () => {
    const csv = generateCsv([makeLink()])
    const firstLine = csv.split('\r\n')[0]
    expect(firstLine).toBe(HEADERS)
  })

  it('produces one data row per unique URL', () => {
    const links = [
      makeLink({ url: 'https://a.com', finalUrl: 'https://a.com' }),
      makeLink({ url: 'https://b.com', finalUrl: 'https://b.com', status: 'dead', httpStatus: 404 }),
    ]
    const rows = parseRfc4180(generateCsv(links))
    expect(rows).toHaveLength(3) // header + 2 data rows
  })

  it('leaves label column empty when label is not set', () => {
    const link = makeLink({ url: 'https://example.com', label: undefined })
    const rows = parseRfc4180(generateCsv([link]))
    const dataRow = rows[1]
    const labelIdx = HEADERS.split(',').indexOf('label')
    expect(dataRow[labelIdx]).toBe('')
  })

  it('populates label column when label is set', () => {
    const link = makeLink({ label: 'My Link' })
    const rows = parseRfc4180(generateCsv([link]))
    const dataRow = rows[1]
    const labelIdx = HEADERS.split(',').indexOf('label')
    expect(dataRow[labelIdx]).toBe('My Link')
  })

  it('leaves snapshot_url and snapshot_date empty when no snapshot', () => {
    const link = makeLink({
      status: 'dead',
      httpStatus: 404,
      archive: { snapshotUrl: null, snapshotDate: null },
    })
    const rows = parseRfc4180(generateCsv([link]))
    const headers = rows[0]
    const dataRow = rows[1]
    const snapUrlIdx = headers.indexOf('snapshot_url')
    const snapDateIdx = headers.indexOf('snapshot_date')
    expect(dataRow[snapUrlIdx]).toBe('')
    expect(dataRow[snapDateIdx]).toBe('')
  })

  it('populates snapshot_url and snapshot_date when snapshot is present', () => {
    const link = makeLink({
      status: 'dead',
      httpStatus: 404,
      archive: {
        snapshotUrl: 'https://web.archive.org/web/20190101/https://example.com',
        snapshotDate: '2019-01-01',
      },
    })
    const rows = parseRfc4180(generateCsv([link]))
    const headers = rows[0]
    const dataRow = rows[1]
    const snapUrlIdx = headers.indexOf('snapshot_url')
    const snapDateIdx = headers.indexOf('snapshot_date')
    expect(dataRow[snapUrlIdx]).toBe('https://web.archive.org/web/20190101/https://example.com')
    expect(dataRow[snapDateIdx]).toBe('2019-01-01')
  })

  it('quotes fields containing commas (RFC 4180)', () => {
    const link = makeLink({ reason: 'server error, connection dropped' })
    const csv = generateCsv([link])
    expect(csv).toContain('"server error, connection dropped"')
  })

  it('escapes double-quotes as "" inside quoted fields (RFC 4180)', () => {
    const link = makeLink({ reason: 'says "not found"' })
    const csv = generateCsv([link])
    expect(csv).toContain('"says ""not found"""')
  })

  it('uses CRLF line endings throughout', () => {
    const csv = generateCsv([makeLink()])
    // Every line break must be \r\n
    // No lone \n should exist
    const withoutCRLF = csv.replace(/\r\n/g, '')
    expect(withoutCRLF).not.toContain('\n')
    expect(withoutCRLF).not.toContain('\r')
  })

  it('column order matches the spec: url,status,http_status,final_url,reason,snapshot_url,snapshot_date,label', () => {
    const csv = generateCsv([makeLink()])
    const firstLine = csv.split('\r\n')[0]
    expect(firstLine).toBe('url,status,http_status,final_url,reason,snapshot_url,snapshot_date,label')
  })

  it('handles fields containing newlines by quoting them', () => {
    const link = makeLink({ reason: 'line1\nline2' })
    const csv = generateCsv([link])
    // Field with newline must be quoted
    expect(csv).toContain('"line1\nline2"')
  })
})
