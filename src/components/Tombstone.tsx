import React, { useState } from 'react'
import type { LinkResult } from '../lib/types'

interface TombstoneProps {
  link: LinkResult
}

/** Format a URL for display — truncate long ones. */
function displayUrl(url: string, maxLen = 70): string {
  if (url.length <= maxLen) return url
  const u = new URL(url)
  const short = u.hostname + (u.pathname.length > 1 ? u.pathname.slice(0, 30) + '…' : '')
  return short
}

export function Tombstone({ link }: TombstoneProps): React.ReactElement {
  const [expanded, setExpanded] = useState(false)

  const statusLabel = link.status === 'dead' ? 'Dead' : 'Wounded'
  const reasonText =
    link.softFail?.reason ??
    link.reason ??
    (link.httpStatus ? `HTTP ${link.httpStatus}` : 'Connection failed')

  const ariaLabel = `${statusLabel} link: ${link.url} — ${reasonText}`

  function handleKeyDown(e: React.KeyboardEvent): void {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setExpanded((v) => !v)
    }
  }

  const statusClass = link.status === 'dead' ? 'tombstone--dead' : 'tombstone--wounded'

  return (
    <article
      className={`tombstone ${statusClass}`}
      aria-label={ariaLabel}
      aria-expanded={expanded}
      tabIndex={0}
      role="button"
      onClick={() => setExpanded((v) => !v)}
      onKeyDown={handleKeyDown}
    >
      <div className="tombstone__header">
        <span className="tombstone__icon" aria-hidden="true">
          {link.status === 'dead' ? (
            /* Cross / tombstone shape */
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true" focusable="false">
              <rect x="7" y="1" width="4" height="10" rx="1" fill="currentColor" />
              <rect x="3" y="4" width="12" height="4" rx="1" fill="currentColor" />
              <rect x="6" y="13" width="6" height="4" rx="1" fill="currentColor" opacity="0.7" />
            </svg>
          ) : (
            /* Warning / wounded shape */
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true" focusable="false">
              <path d="M9 1L17 16H1L9 1z" fill="currentColor" opacity="0.85" />
              <rect x="8" y="6" width="2" height="5" rx="1" fill="var(--color-bg)" />
              <circle cx="9" cy="13" r="1" fill="var(--color-bg)" />
            </svg>
          )}
        </span>
        <div className="tombstone__summary">
          <span className="tombstone__status-badge" aria-hidden="true">
            {statusLabel}
          </span>
          <span className="tombstone__url" title={link.url}>
            {displayUrl(link.url)}
          </span>
        </div>
        <span className="tombstone__toggle" aria-hidden="true">
          {expanded ? '▲' : '▼'}
        </span>
      </div>

      {expanded && (
        <div className="tombstone__details" id={`tombstone-details-${encodeURIComponent(link.url).slice(0, 40)}`}>
          {link.httpStatus !== null && (
            <p className="tombstone__detail-row">
              <span className="tombstone__detail-key">HTTP status</span>
              <span className="tombstone__detail-val">{link.httpStatus}</span>
            </p>
          )}
          <p className="tombstone__detail-row">
            <span className="tombstone__detail-key">Reason</span>
            <span className="tombstone__detail-val">{reasonText}</span>
          </p>
          {link.finalUrl && link.finalUrl !== link.url && (
            <p className="tombstone__detail-row">
              <span className="tombstone__detail-key">Redirected to</span>
              <span className="tombstone__detail-val tombstone__detail-val--url">
                {link.finalUrl}
              </span>
            </p>
          )}
          <p className="tombstone__detail-row">
            <span className="tombstone__detail-key">Full URL</span>
            <span className="tombstone__detail-val tombstone__detail-val--url">
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="tombstone__link"
                tabIndex={0}
                onClick={(e) => e.stopPropagation()}
                aria-label={`Open original URL in new tab: ${link.url}`}
              >
                {link.url}
              </a>
            </span>
          </p>
        </div>
      )}
    </article>
  )
}
