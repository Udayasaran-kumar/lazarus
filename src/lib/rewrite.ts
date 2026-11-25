import type { RewriteMode, RewriteResult } from './types'

/** Minimal representation of a link passed to rewrite — a subset of ExtractedLink + archive data. */
export interface RewriteLink {
  url: string
  snapshotUrl: string | null
  occurrences: { offset: number }[]
}

/**
 * Rewrite `input` by substituting or annotating each dead/wounded link with
 * its archive snapshot URL.
 *
 * @param input  The original text.
 * @param links  Links to process (carry snapshotUrl from archive lookup).
 * @param mode   'replace' — swap the original URL span; 'append' — keep the
 *               original URL and insert an archive annotation after it.
 * @param format Optional format hint: 'markdown' | 'html' | 'plain'.
 *               Defaults to 'plain'.
 */
export function rewrite(
  input: string,
  links: RewriteLink[],
  mode: RewriteMode,
  format: 'markdown' | 'html' | 'plain' = 'plain',
): RewriteResult {
  // Collect all individual substitution operations (one per occurrence).
  // Each operation describes a region in the input to replace.
  const unresolved: string[] = []

  type Substitution = {
    start: number   // offset in input where substitution begins
    end: number     // offset in input where substitution ends (exclusive)
    replacement: string
  }

  const subs: Substitution[] = []

  for (const link of links) {
    if (link.snapshotUrl === null) {
      unresolved.push(link.url)
      continue
    }
    const snap = link.snapshotUrl

    for (const occ of link.occurrences) {
      const { offset } = occ
      const urlEnd = offset + link.url.length

      if (format === 'markdown') {
        // Check whether this URL sits inside a Markdown inline link: [text](URL)
        // The character just before the URL offset should be '('
        if (offset > 0 && input[offset - 1] === '(') {
          if (mode === 'replace') {
            // Replace just the URL inside the parens
            subs.push({ start: offset, end: urlEnd, replacement: snap })
          } else {
            // Append mode: add ([archived](snap)) after the closing `)`.
            // Find the matching closing paren for this link.
            const closeParenIdx = urlEnd // the ')' is right after the URL
            subs.push({
              start: closeParenIdx,
              end: closeParenIdx + 1,
              replacement: `) ([archived](${snap}))`,
            })
          }
          continue
        }
      }

      if (format === 'html') {
        if (mode === 'replace') {
          // Replace the URL span directly (works for href="URL")
          subs.push({ start: offset, end: urlEnd, replacement: snap })
        } else {
          // Append mode: insert <a href="snap">(archived)</a> after </a>.
          // Find the </a> that follows the current URL.
          const closeTag = input.indexOf('</a>', urlEnd)
          if (closeTag !== -1) {
            const afterClose = closeTag + '</a>'.length
            subs.push({
              start: afterClose,
              end: afterClose,
              replacement: ` <a href="${snap}">(archived)</a>`,
            })
          } else {
            // No </a> found — fall back to plain append
            subs.push({
              start: urlEnd,
              end: urlEnd,
              replacement: ` (archived: ${snap})`,
            })
          }
        }
        continue
      }

      // Plain text
      if (mode === 'replace') {
        subs.push({ start: offset, end: urlEnd, replacement: snap })
      } else {
        subs.push({
          start: urlEnd,
          end: urlEnd,
          replacement: ` (archived: ${snap})`,
        })
      }
    }
  }

  // Apply substitutions in reverse order so earlier offsets stay valid.
  subs.sort((a, b) => b.start - a.start)

  let output = input
  for (const sub of subs) {
    output = output.slice(0, sub.start) + sub.replacement + output.slice(sub.end)
  }

  return { output, unresolved }
}
