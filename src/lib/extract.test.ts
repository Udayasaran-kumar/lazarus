import { describe, it, expect } from 'vitest'
import { extractLinks } from './extract'

// ─── Markdown inline links ────────────────────────────────────────────────────

describe('Markdown inline links', () => {
  it('extracts a single inline link', () => {
    const links = extractLinks('[Example](https://example.com)', 'markdown')
    expect(links).toHaveLength(1)
    expect(links[0].url).toBe('https://example.com')
    expect(links[0].label).toBe('Example')
  })

  it('extracts multiple inline links', () => {
    const input = '[A](https://a.com) and [B](https://b.com)'
    const urls = extractLinks(input, 'markdown').map((l) => l.url)
    expect(urls).toEqual(expect.arrayContaining(['https://a.com', 'https://b.com']))
    expect(urls).toHaveLength(2)
  })

  it('extracts image links', () => {
    const input = '![alt](https://img.example.com/pic.png)'
    const links = extractLinks(input, 'markdown')
    expect(links).toHaveLength(1)
    expect(links[0].url).toBe('https://img.example.com/pic.png')
  })
})

// ─── Markdown reference-style links ──────────────────────────────────────────

describe('Markdown reference-style links', () => {
  it('extracts a reference link', () => {
    const input = '[Example][ref]\n\n[ref]: https://example.com'
    const links = extractLinks(input, 'markdown')
    expect(links).toHaveLength(1)
    expect(links[0].url).toBe('https://example.com')
  })

  it('extracts multiple reference links with different ids', () => {
    const input = '[A][a] and [B][b]\n\n[a]: https://a.com\n[b]: https://b.com'
    const urls = extractLinks(input, 'markdown').map((l) => l.url)
    expect(urls).toEqual(expect.arrayContaining(['https://a.com', 'https://b.com']))
  })

  it('handles implicit reference where id equals text', () => {
    const input = '[https://example.com][]\n\n[https://example.com]: https://example.com'
    const links = extractLinks(input, 'markdown')
    const urls = links.map((l) => l.url)
    expect(urls).toContain('https://example.com')
  })
})

// ─── Bare URLs in Markdown ────────────────────────────────────────────────────

describe('bare URLs in Markdown', () => {
  it('extracts a bare https URL', () => {
    const input = 'Visit https://example.com for more.'
    const links = extractLinks(input, 'markdown')
    expect(links.map((l) => l.url)).toContain('https://example.com')
  })

  it('extracts a bare http URL', () => {
    const input = 'See http://old.example.com here.'
    const links = extractLinks(input, 'markdown')
    expect(links.map((l) => l.url)).toContain('http://old.example.com')
  })

  it('strips trailing period from bare URL', () => {
    const input = 'Go to https://example.com.'
    const links = extractLinks(input, 'markdown')
    expect(links.map((l) => l.url)).toContain('https://example.com')
    expect(links.map((l) => l.url)).not.toContain('https://example.com.')
  })
})

// ─── HTML extraction ──────────────────────────────────────────────────────────

describe('HTML <a href> extraction', () => {
  it('extracts href from anchor tags', () => {
    const input = '<a href="https://example.com">link</a>'
    const links = extractLinks(input, 'html')
    expect(links).toHaveLength(1)
    expect(links[0].url).toBe('https://example.com')
    expect(links[0].label).toBe('link')
  })

  it('extracts src from img tags', () => {
    const input = '<img src="https://example.com/img.png" alt="pic">'
    const links = extractLinks(input, 'html')
    expect(links.map((l) => l.url)).toContain('https://example.com/img.png')
  })

  it('extracts href from link tags', () => {
    const input = '<link href="https://example.com/style.css" rel="stylesheet">'
    const links = extractLinks(input, 'html')
    expect(links.map((l) => l.url)).toContain('https://example.com/style.css')
  })
})

// ─── Non-http(s) schemes excluded ────────────────────────────────────────────

describe('scheme exclusion', () => {
  it('excludes javascript: URLs', () => {
    const input = '<a href="javascript:void(0)">click</a>'
    expect(extractLinks(input, 'html')).toHaveLength(0)
  })

  it('excludes mailto: URLs', () => {
    const input = '[email](mailto:user@example.com)'
    expect(extractLinks(input, 'markdown')).toHaveLength(0)
  })

  it('excludes tel: URLs', () => {
    const input = '<a href="tel:+15555555555">call</a>'
    expect(extractLinks(input, 'html')).toHaveLength(0)
  })

  it('excludes data: URLs', () => {
    const input = '<img src="data:image/png;base64,abc">'
    expect(extractLinks(input, 'html')).toHaveLength(0)
  })

  it('excludes place: URLs in bookmarks', () => {
    const input = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DT><A HREF="place:sort=8&maxResults=10">Recent Tags</A>
<DT><A HREF="https://example.com">Example</A>`
    const links = extractLinks(input, 'bookmarks')
    expect(links.map((l) => l.url)).not.toContain('place:sort=8&maxResults=10')
    expect(links.map((l) => l.url)).toContain('https://example.com')
  })
})

// ─── Plain-text extraction ────────────────────────────────────────────────────

describe('plain-text URL extraction', () => {
  it('extracts URLs separated by whitespace', () => {
    const input = 'https://a.com https://b.com'
    const urls = extractLinks(input, 'plain').map((l) => l.url)
    expect(urls).toContain('https://a.com')
    expect(urls).toContain('https://b.com')
  })

  it('strips trailing comma', () => {
    const input = 'https://example.com,'
    expect(extractLinks(input, 'plain')[0].url).toBe('https://example.com')
  })

  it('strips trailing closing paren', () => {
    const input = '(https://example.com)'
    expect(extractLinks(input, 'plain')[0].url).toBe('https://example.com')
  })

  it('strips trailing closing bracket', () => {
    const input = '[https://example.com]'
    expect(extractLinks(input, 'plain')[0].url).toBe('https://example.com')
  })

  it('strips trailing period', () => {
    const input = 'https://example.com.'
    expect(extractLinks(input, 'plain')[0].url).toBe('https://example.com')
  })
})

// ─── Bookmarks.html parsing ───────────────────────────────────────────────────

describe('bookmarks.html parsing', () => {
  const bookmarksHtml = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<!-- This is an automatically generated file. -->
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<DL><p>
  <DT><A HREF="https://github.com" ADD_DATE="1600000000">GitHub</A>
  <DT><A HREF="https://example.com" ADD_DATE="1500000000">Example Domain</A>
  <DT><A HREF="place:sort=8&maxResults=10">Recent Tags</A>
  <DT><A HREF="https://old-site.example.org">Old Site</A>
</DL>`

  it('extracts bookmark URLs', () => {
    const links = extractLinks(bookmarksHtml, 'bookmarks')
    const urls = links.map((l) => l.url)
    expect(urls).toContain('https://github.com')
    expect(urls).toContain('https://example.com')
    expect(urls).toContain('https://old-site.example.org')
  })

  it('extracts bookmark labels', () => {
    const links = extractLinks(bookmarksHtml, 'bookmarks')
    const github = links.find((l) => l.url === 'https://github.com')
    expect(github?.label).toBe('GitHub')
  })

  it('excludes place: URLs', () => {
    const links = extractLinks(bookmarksHtml, 'bookmarks')
    expect(links.map((l) => l.url).some((u) => u.startsWith('place:'))).toBe(false)
  })
})

// ─── Deduplication ───────────────────────────────────────────────────────────

describe('deduplication', () => {
  it('deduplicates the same URL appearing twice, tracking two offsets', () => {
    const input = 'https://example.com https://example.com'
    const links = extractLinks(input, 'plain')
    expect(links).toHaveLength(1)
    expect(links[0].occurrences).toHaveLength(2)
  })

  it('deduplicates the same URL in HTML', () => {
    const input = '<a href="https://example.com">a</a> <a href="https://example.com">b</a>'
    const links = extractLinks(input, 'html')
    expect(links).toHaveLength(1)
    expect(links[0].occurrences).toHaveLength(2)
  })

  it('keeps different URLs separate', () => {
    const input = 'https://a.com https://b.com'
    expect(extractLinks(input, 'plain')).toHaveLength(2)
  })
})

// ─── Offset invariant ────────────────────────────────────────────────────────

describe('offset invariant', () => {
  it('satisfies input.slice(offset, offset + url.length) === url for plain text', () => {
    const input = 'Go to https://example.com and https://other.org now'
    const links = extractLinks(input, 'plain')
    for (const link of links) {
      for (const occ of link.occurrences) {
        expect(input.slice(occ.offset, occ.offset + link.url.length)).toBe(link.url)
      }
    }
  })

  it('satisfies offset invariant for Markdown inline links', () => {
    const input = 'See [docs](https://docs.example.com) and [home](https://example.com)'
    const links = extractLinks(input, 'markdown')
    for (const link of links) {
      for (const occ of link.occurrences) {
        expect(input.slice(occ.offset, occ.offset + link.url.length)).toBe(link.url)
      }
    }
  })

  it('satisfies offset invariant for HTML', () => {
    const input = '<a href="https://example.com">link</a>'
    const links = extractLinks(input, 'html')
    for (const link of links) {
      for (const occ of link.occurrences) {
        expect(input.slice(occ.offset, occ.offset + link.url.length)).toBe(link.url)
      }
    }
  })

  it('satisfies offset invariant for reference-style Markdown', () => {
    const input = '[text][ref]\n\n[ref]: https://example.com'
    const links = extractLinks(input, 'markdown')
    for (const link of links) {
      for (const occ of link.occurrences) {
        expect(input.slice(occ.offset, occ.offset + link.url.length)).toBe(link.url)
      }
    }
  })
})

// ─── Auto-detection ───────────────────────────────────────────────────────────

describe('format auto-detection', () => {
  it('auto-detects bookmarks by DOCTYPE', () => {
    const input = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DT><A HREF="https://example.com">Example</A>`
    const links = extractLinks(input)
    expect(links.map((l) => l.url)).toContain('https://example.com')
  })

  it('auto-detects HTML by leading <html tag', () => {
    const input = '<html><body><a href="https://example.com">link</a></body></html>'
    const links = extractLinks(input)
    expect(links.map((l) => l.url)).toContain('https://example.com')
  })

  it('auto-detects Markdown by [text](url) pattern', () => {
    const input = '[Example](https://example.com)'
    const links = extractLinks(input)
    expect(links.map((l) => l.url)).toContain('https://example.com')
  })
})
