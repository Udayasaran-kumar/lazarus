import type { ExtractedLink } from './types'

type Hint = 'markdown' | 'html' | 'bookmarks' | 'plain'

/** Detect the input format when no hint is supplied. */
function detectFormat(input: string): Hint {
  const trimmed = input.trimStart()
  if (/<!DOCTYPE\s+NETSCAPE-Bookmark-file/i.test(trimmed)) return 'bookmarks'
  if (/^<(!DOCTYPE html|html[\s>])/i.test(trimmed)) return 'html'
  // Any leading tag that looks like HTML (not a bookmark DOCTYPE)
  if (/^\s*<[a-z]/i.test(trimmed) && /<\/?(a|img|link|p|div|span|head|body)\b/i.test(trimmed)) {
    return 'html'
  }
  if (/\[[^\]]+\]\s*\(https?:\/\//i.test(input) || /\[[^\]]*\]\s*\[/i.test(input)) {
    return 'markdown'
  }
  return 'plain'
}

/** Merge a new occurrence into the deduplication map. */
function addOccurrence(
  map: Map<string, ExtractedLink>,
  url: string,
  offset: number,
  label?: string,
): void {
  const existing = map.get(url)
  if (existing) {
    existing.occurrences.push({ offset })
  } else {
    map.set(url, { url, label, occurrences: [{ offset }] })
  }
}

/** Strip trailing punctuation characters that commonly follow URLs in prose. */
function stripTrailing(url: string): string {
  // Remove balanced trailing chars: ), ] then . , ) ] in a loop
  let prev = ''
  while (prev !== url) {
    prev = url
    url = url.replace(/[.,)\]]+$/, '')
  }
  return url
}

const HTTP_RE = /https?:\/\//i

/** Extract links from Markdown text. */
function extractMarkdown(input: string): Map<string, ExtractedLink> {
  const map = new Map<string, ExtractedLink>()

  // Pass 1: collect reference definitions  [id]: url  (case-insensitive id)
  const refDefs = new Map<string, string>() // normalized id -> url
  const refDefRe = /^\s*\[([^\]]+)\]:\s*(<[^>]+>|(\S+))/gm
  let m: RegExpExecArray | null
  while ((m = refDefRe.exec(input)) !== null) {
    const id = m[1].toLowerCase().trim()
    // url can be in <> or bare
    const raw = m[2].startsWith('<') ? m[2].slice(1, -1) : m[3]
    const url = stripTrailing(raw)
    if (HTTP_RE.test(url)) {
      refDefs.set(id, url)
      // Record the offset of the URL itself inside the definition line
      const lineStart = m.index
      const urlStart = input.indexOf(raw, lineStart + m[1].length + 2)
      if (urlStart !== -1) {
        addOccurrence(map, url, urlStart)
      }
    }
  }

  // Pass 2: inline links  [text](url)  and  ![alt](url)
  const inlineRe = /!?\[([^\]]*)\]\(([^)]+)\)/g
  while ((m = inlineRe.exec(input)) !== null) {
    const raw = m[2].trim()
    const url = stripTrailing(raw)
    if (!HTTP_RE.test(url)) continue
    // Offset: position of the URL inside the parens
    const parenOpen = m.index + m[0].indexOf('(') + 1
    const urlOffset = input.indexOf(raw, parenOpen)
    if (urlOffset !== -1) {
      addOccurrence(map, url, urlOffset, m[1] || undefined)
    }
  }

  // Pass 3: reference-style links  [text][id]  and  [text][]
  const refLinkRe = /\[([^\]]+)\]\[([^\]]*)\]/g
  while ((m = refLinkRe.exec(input)) !== null) {
    const text = m[1]
    const rawId = m[2].trim()
    const id = (rawId === '' ? text : rawId).toLowerCase().trim()
    const url = refDefs.get(id)
    if (!url) continue
    // The occurrence we care about for rewriting is where the definition URL sits.
    // The map already has that offset from Pass 1; nothing extra needed here
    // unless we want to record the usage site. For the offset invariant tests
    // the definition site is what matters for rewriting. Skip duplicates.
    if (!map.has(url)) {
      // Should have been added in Pass 1; add as fallback
      addOccurrence(map, url, 0)
    }
  }

  // Pass 4: bare URLs not inside link syntax
  const bareRe = /https?:\/\/[^\s<>"')\]]+/gi
  while ((m = bareRe.exec(input)) !== null) {
    // Skip if this position is inside an already-parsed inline or ref link
    const url = stripTrailing(m[0])
    if (!HTTP_RE.test(url)) continue
    // Check if the character just before the match is '(' — if so it's already
    // captured as an inline link.
    const before = m.index > 0 ? input[m.index - 1] : ''
    if (before === '(') continue
    addOccurrence(map, url, m.index)
  }

  return map
}

/** Extract links from HTML or bookmarks text using DOMParser. */
function extractHtml(input: string, isBookmarks: boolean): Map<string, ExtractedLink> {
  const map = new Map<string, ExtractedLink>()

  // We're in a browser (or jsdom) environment.
  const parser = new DOMParser()
  const doc = parser.parseFromString(input, 'text/html')

  const selectors: Array<{ selector: string; attr: string; labelAttr?: string }> = [
    { selector: 'a[href]', attr: 'href', labelAttr: undefined },
    { selector: 'img[src]', attr: 'src' },
    { selector: 'link[href]', attr: 'href' },
  ]

  for (const { selector, attr } of selectors) {
    const els = doc.querySelectorAll(selector)
    els.forEach((el) => {
      const rawAttr = el.getAttribute(attr)
      if (!rawAttr) return
      // For <a href>, use the attribute value directly (not el.href which resolves relative URLs)
      const url = rawAttr.trim()
      if (!HTTP_RE.test(url)) return // excludes javascript:, mailto:, tel:, data:, place:, etc.

      const label =
        el.tagName.toLowerCase() === 'a'
          ? (el.textContent?.trim() || undefined)
          : undefined

      // Find the actual offset in the original input string
      // We search for the attribute value as it appears in the raw HTML
      // Use a targeted search near where the element's outerHTML would be
      const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const attrRe = new RegExp(`(?:href|src)=["']${escaped}["']`, 'i')
      const attrMatch = attrRe.exec(input)
      const quoteOffset = attrMatch ? attrMatch.index + attrMatch[0].indexOf(url) : 0

      addOccurrence(map, url, quoteOffset, isBookmarks ? label : label)
    })
  }

  return map
}

/** Extract links from plain text (whitespace-delimited tokens). */
function extractPlain(input: string): Map<string, ExtractedLink> {
  const map = new Map<string, ExtractedLink>()
  // Split on whitespace and angle-brackets; find tokens containing a URL
  const tokenRe = /https?:\/\/[^\s<>"]+/gi
  let m: RegExpExecArray | null
  while ((m = tokenRe.exec(input)) !== null) {
    const raw = m[0]
    const url = stripTrailing(raw)
    if (!HTTP_RE.test(url)) continue
    addOccurrence(map, url, m.index)
  }
  return map
}

/**
 * Extract every http(s) link from `input`.
 *
 * @param input  Raw text (Markdown, HTML, bookmarks.html, or plain text).
 * @param hint   Optional format hint; auto-detected when absent.
 */
export function extractLinks(input: string, hint?: Hint): ExtractedLink[] {
  const format = hint ?? detectFormat(input)

  let map: Map<string, ExtractedLink>
  switch (format) {
    case 'markdown':
      map = extractMarkdown(input)
      break
    case 'bookmarks':
      map = extractHtml(input, true)
      break
    case 'html':
      map = extractHtml(input, false)
      break
    case 'plain':
    default:
      map = extractPlain(input)
      break
  }

  return Array.from(map.values())
}
