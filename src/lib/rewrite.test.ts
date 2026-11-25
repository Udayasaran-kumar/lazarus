import { describe, it, expect } from 'vitest'
import { rewrite } from './rewrite'
import type { ExtractedLink } from './types'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function link(
  url: string,
  snapshotUrl: string | null,
  offset: number,
  options: { label?: string } = {},
): ExtractedLink & { snapshotUrl: string | null } {
  return {
    url,
    label: options.label,
    occurrences: [{ offset }],
    snapshotUrl,
  }
}

type LinkArg = {
  url: string
  snapshotUrl: string | null
  occurrences: { offset: number }[]
  label?: string
}

// ---------------------------------------------------------------------------
// Plain text
// ---------------------------------------------------------------------------

describe('rewrite — plain text, replace mode', () => {
  it('replaces a dead URL with its snapshot URL', () => {
    const input = 'See https://example.com/old for details.'
    const offset = input.indexOf('https://example.com/old')
    const links: LinkArg[] = [link('https://example.com/old', 'https://web.archive.org/web/20190101/https://example.com/old', offset)]
    const result = rewrite(input, links, 'replace')
    expect(result.output).toBe('See https://web.archive.org/web/20190101/https://example.com/old for details.')
    expect(result.unresolved).toHaveLength(0)
  })

  it('appends "(archived: <snap>)" after URL in append mode', () => {
    const input = 'See https://example.com/old for details.'
    const offset = input.indexOf('https://example.com/old')
    const links: LinkArg[] = [link('https://example.com/old', 'https://web.archive.org/web/20190101/https://example.com/old', offset)]
    const result = rewrite(input, links, 'append')
    expect(result.output).toContain('https://example.com/old (archived: https://web.archive.org/web/20190101/https://example.com/old)')
    expect(result.unresolved).toHaveLength(0)
  })

  it('leaves a URL unchanged and adds to unresolved when no snapshot exists', () => {
    const input = 'See https://example.com/gone for details.'
    const offset = input.indexOf('https://example.com/gone')
    const links: LinkArg[] = [link('https://example.com/gone', null, offset)]
    const result = rewrite(input, links, 'replace')
    expect(result.output).toBe(input)
    expect(result.unresolved).toContain('https://example.com/gone')
  })

  it('rewrites all occurrences of the same URL', () => {
    const url = 'https://example.com/old'
    const snap = 'https://web.archive.org/web/20190101/https://example.com/old'
    const input = `Visit ${url} and also ${url} again.`
    const offset1 = input.indexOf(url)
    const offset2 = input.indexOf(url, offset1 + 1)
    const links: LinkArg[] = [{
      url,
      snapshotUrl: snap,
      occurrences: [{ offset: offset1 }, { offset: offset2 }],
    }]
    const result = rewrite(input, links, 'replace')
    // The snapshot URL contains the original URL as a path segment, so we
    // verify by checking the expected final string directly.
    const expected = `Visit ${snap} and also ${snap} again.`
    expect(result.output).toBe(expected)
  })
})

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

describe('rewrite — Markdown, replace mode', () => {
  it('replaces only the URL inside () in a Markdown inline link', () => {
    const url = 'https://example.com/old'
    const snap = 'https://web.archive.org/web/20190101/https://example.com/old'
    const input = `See [text](${url}) for details.`
    // The URL inside () is at offset for the URL part only
    const offset = input.indexOf(url)
    const links: LinkArg[] = [link(url, snap, offset)]
    const result = rewrite(input, links, 'replace', 'markdown')
    expect(result.output).toBe(`See [text](${snap}) for details.`)
  })
})

describe('rewrite — Markdown, append mode', () => {
  it('appends ([archived](<snap>)) after the Markdown link', () => {
    const url = 'https://example.com/old'
    const snap = 'https://web.archive.org/web/20190101/https://example.com/old'
    const input = `See [text](${url}) for details.`
    const offset = input.indexOf(url)
    const links: LinkArg[] = [link(url, snap, offset)]
    const result = rewrite(input, links, 'append', 'markdown')
    // Should produce: [text](url) ([archived](snap))
    expect(result.output).toContain(`[text](${url}) ([archived](${snap}))`)
  })
})

// ---------------------------------------------------------------------------
// HTML
// ---------------------------------------------------------------------------

describe('rewrite — HTML, append mode', () => {
  it('inserts <a href="snap">(archived)</a> after </a>', () => {
    const url = 'https://example.com/old'
    const snap = 'https://web.archive.org/web/20190101/https://example.com/old'
    const input = `Click <a href="${url}">here</a> to read.`
    const offset = input.indexOf(url)
    const links: LinkArg[] = [link(url, snap, offset)]
    const result = rewrite(input, links, 'append', 'html')
    expect(result.output).toContain(`</a> <a href="${snap}">(archived)</a>`)
  })

  it('replaces href URL in replace mode', () => {
    const url = 'https://example.com/old'
    const snap = 'https://web.archive.org/web/20190101/https://example.com/old'
    const input = `Click <a href="${url}">here</a> to read.`
    const offset = input.indexOf(url)
    const links: LinkArg[] = [link(url, snap, offset)]
    const result = rewrite(input, links, 'replace', 'html')
    expect(result.output).toContain(`href="${snap}"`)
    expect(result.output).not.toContain(`href="${url}"`)
  })
})

// ---------------------------------------------------------------------------
// No snapshot → unresolved
// ---------------------------------------------------------------------------

describe('rewrite — no snapshot', () => {
  it('adds URLs without snapshot to unresolved list', () => {
    const input = 'See https://example.com/gone for details.'
    const offset = input.indexOf('https://example.com/gone')
    const links: LinkArg[] = [link('https://example.com/gone', null, offset)]
    const result = rewrite(input, links, 'append')
    expect(result.unresolved).toContain('https://example.com/gone')
    expect(result.output).toBe(input) // unchanged
  })

  it('handles mix of resolved and unresolved links', () => {
    const url1 = 'https://example.com/old'
    const url2 = 'https://example.com/gone'
    const snap = 'https://web.archive.org/web/20190101/https://example.com/old'
    const input = `${url1} and ${url2}`
    const links: LinkArg[] = [
      link(url1, snap, 0),
      link(url2, null, input.indexOf(url2)),
    ]
    const result = rewrite(input, links, 'replace')
    expect(result.output).toContain(snap)
    expect(result.output).toContain(url2) // unchanged
    expect(result.unresolved).toEqual([url2])
  })
})
