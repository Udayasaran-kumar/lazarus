import React from 'react'
import type { LinkResult } from '../lib/types'

interface SpiritProps {
  link: LinkResult
}

/** Format ISO date YYYY-MM-DD to "DD Month YYYY". */
function formatDate(iso: string): string {
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ]
  const [yyyy, mm, dd] = iso.split('-')
  const month = months[parseInt(mm, 10) - 1] ?? mm
  return `${parseInt(dd, 10)} ${month} ${yyyy}`
}

/** Truncate a URL for display. */
function displayUrl(url: string, maxLen = 70): string {
  if (url.length <= maxLen) return url
  try {
    const u = new URL(url)
    return u.hostname + (u.pathname.length > 1 ? u.pathname.slice(0, 30) + '…' : '')
  } catch {
    return url.slice(0, maxLen) + '…'
  }
}

export function Spirit({ link }: SpiritProps): React.ReactElement {
  const snapshotUrl = link.archive?.snapshotUrl ?? ''
  const snapshotDate = link.archive?.snapshotDate ?? ''
  const dateFormatted = snapshotDate ? formatDate(snapshotDate) : 'unknown date'

  const ariaLabel = `Resurrected link: ${link.url} — archived ${dateFormatted}`

  return (
    <article
      className="spirit"
      aria-label={ariaLabel}
      aria-describedby={`spirit-snap-${encodeURIComponent(link.url).slice(0, 40)}`}
    >
      <div className="spirit__glow" aria-hidden="true" />
      <div className="spirit__body">
        <span className="spirit__icon" aria-hidden="true">
          {/* Rising spirit — flame-like shape */}
          <svg width="18" height="20" viewBox="0 0 18 20" fill="none" aria-hidden="true" focusable="false">
            <path
              d="M9 19 C5 19 2 16 2 12 C2 8 5 6 7 4 C7 7 9 8 9 8 C9 8 11 6 10 2 C13 4 16 7 16 12 C16 16 13 19 9 19Z"
              fill="currentColor"
              opacity="0.9"
            />
            <path
              d="M9 15 C7.5 15 6 13.5 6 12 C6 10 7.5 9 9 9 C9 10 10 11 10 11 C10 11 11 10 10.5 8.5 C12 9.5 13 11 13 12 C13 13.5 11.5 15 9 15Z"
              fill="var(--color-bg)"
              opacity="0.5"
            />
          </svg>
        </span>
        <div className="spirit__content">
          <span className="spirit__badge" aria-hidden="true">Resurrected</span>
          <span className="spirit__original-url" title={link.url}>
            {displayUrl(link.url)}
          </span>
          <p
            className="spirit__snapshot"
            id={`spirit-snap-${encodeURIComponent(link.url).slice(0, 40)}`}
          >
            <a
              href={snapshotUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="spirit__snapshot-link"
              aria-label={`View archived version from ${dateFormatted}: ${snapshotUrl}`}
            >
              <span className="spirit__snapshot-date">Archived {dateFormatted}</span>
              <span className="spirit__snapshot-url" aria-hidden="true">
                {displayUrl(snapshotUrl, 60)}
              </span>
            </a>
          </p>
        </div>
      </div>
    </article>
  )
}
