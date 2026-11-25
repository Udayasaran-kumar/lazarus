import React, { useState } from 'react'
import type { LinkResult, RewriteMode } from '../lib/types'
import { Tombstone } from './Tombstone'
import { Spirit } from './Spirit'
import { rewrite } from '../lib/rewrite'
import { generateCsv } from '../lib/report'

interface GraveyardProps {
  links: LinkResult[]
  rawInput: string
  checked: number
  total: number
  isChecking: boolean
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

export function Graveyard({
  links,
  rawInput,
  checked,
  total,
  isChecking,
}: GraveyardProps): React.ReactElement {
  const [mode, setMode] = useState<RewriteMode>('replace')
  const [rewriteOutput, setRewriteOutput] = useState<string | null>(null)
  const [copyNotice, setCopyNotice] = useState(false)

  const alive = links.filter((l) => l.status === 'alive')
  const dead = links.filter((l) => l.status === 'dead')
  const wounded = links.filter((l) => l.status === 'wounded')
  const unknown = links.filter((l) => l.status === 'unknown')

  // Tombstones: dead/wounded with no snapshot
  const tombstones = [...dead, ...wounded].filter((l) => !l.archive?.snapshotUrl)
  // Spirits: dead/wounded with a snapshot
  const spirits = [...dead, ...wounded].filter((l) => !!l.archive?.snapshotUrl)

  const percent = total > 0 ? Math.round((checked / total) * 100) : 0

  function handleRewrite(): void {
    const rewriteLinks = links
      .filter((l) => l.status === 'dead' || l.status === 'wounded')
      .map((l) => ({
        url: l.url,
        snapshotUrl: l.archive?.snapshotUrl ?? null,
        occurrences: l.occurrences,
      }))
    const result = rewrite(rawInput, rewriteLinks, mode)
    setRewriteOutput(result.output)
  }

  async function handleCopy(): Promise<void> {
    if (!rewriteOutput) return
    try {
      await navigator.clipboard.writeText(rewriteOutput)
      setCopyNotice(true)
      setTimeout(() => setCopyNotice(false), 2500)
    } catch {
      // fallback: select textarea
    }
  }

  function handleDownloadCsv(): void {
    const csv = generateCsv(links)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `lazarus-report-${today()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section className="graveyard" aria-label="Results graveyard">
      {/* Progress bar */}
      {isChecking && (
        <div className="graveyard__progress" role="status" aria-live="polite" aria-label={`Checking links: ${checked} of ${total}`}>
          <div className="graveyard__progress-label">
            <span>
              Checking links…{' '}
              <strong>{checked}</strong> / <strong>{total}</strong>
            </span>
            <span>{percent}%</span>
          </div>
          <div
            className="graveyard__progress-bar"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${percent}% complete`}
          >
            <div
              className="graveyard__progress-fill"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Summary count bar */}
      {links.length > 0 && (
        <div className="graveyard__summary" aria-label="Link status summary">
          <div className="graveyard__count graveyard__count--alive">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" focusable="false">
              <circle cx="7" cy="7" r="6" fill="currentColor" />
              <path d="M4 7l2 2 4-4" stroke="var(--color-bg)" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <span>{alive.length}</span>
            <span className="graveyard__count-label">Alive</span>
          </div>
          <div className="graveyard__count graveyard__count--dead">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" focusable="false">
              <rect x="5" y="1" width="4" height="8" rx="1" fill="currentColor" />
              <rect x="2" y="3.5" width="10" height="3" rx="1" fill="currentColor" />
              <rect x="4.5" y="11" width="5" height="2" rx="1" fill="currentColor" opacity="0.7" />
            </svg>
            <span>{dead.length}</span>
            <span className="graveyard__count-label">Dead</span>
          </div>
          <div className="graveyard__count graveyard__count--wounded">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" focusable="false">
              <path d="M7 1L13 12H1L7 1z" fill="currentColor" />
              <rect x="6" y="5" width="2" height="4" rx="1" fill="var(--color-bg)" />
              <circle cx="7" cy="10.5" r="0.8" fill="var(--color-bg)" />
            </svg>
            <span>{wounded.length}</span>
            <span className="graveyard__count-label">Wounded</span>
          </div>
          <div className="graveyard__count graveyard__count--unknown">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" focusable="false">
              <circle cx="7" cy="7" r="6" fill="currentColor" opacity="0.7" />
              <text x="7" y="11" textAnchor="middle" fontSize="9" fill="var(--color-bg)" fontWeight="bold">?</text>
            </svg>
            <span>{unknown.length}</span>
            <span className="graveyard__count-label">Unknown</span>
          </div>
        </div>
      )}

      {/* Dynamic sections with aria-live */}
      <div aria-live="polite" aria-label="Link check results" className="graveyard__results">

        {/* Tombstones — dead/wounded, no snapshot */}
        {tombstones.length > 0 && (
          <div className="graveyard__section">
            <h2 className="graveyard__section-title">
              <span className="graveyard__section-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true" focusable="false">
                  <rect x="8" y="2" width="6" height="12" rx="2" fill="currentColor" opacity="0.9" />
                  <rect x="4" y="6" width="14" height="4" rx="1.5" fill="currentColor" />
                  <rect x="7" y="16" width="8" height="4" rx="1" fill="currentColor" opacity="0.6" />
                </svg>
              </span>
              Lost Links
              <span className="graveyard__section-count">({tombstones.length})</span>
            </h2>
            <p className="graveyard__section-desc">Dead or wounded links — no archive snapshot found.</p>
            <div className="graveyard__cards">
              {tombstones.map((link) => (
                <Tombstone key={link.url} link={link} />
              ))}
            </div>
          </div>
        )}

        {/* Spirits — dead/wounded with snapshot */}
        {spirits.length > 0 && (
          <div className="graveyard__section">
            <h2 className="graveyard__section-title">
              <span className="graveyard__section-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true" focusable="false">
                  <path
                    d="M11 21C7 21 3 18 3 13C3 8 7 5.5 9 3C9 7 11 8.5 11 8.5C11 8.5 13 6.5 12 2C15 4 19 8 19 13C19 18 15 21 11 21Z"
                    fill="currentColor"
                    opacity="0.9"
                  />
                </svg>
              </span>
              Resurrected Links
              <span className="graveyard__section-count">({spirits.length})</span>
            </h2>
            <p className="graveyard__section-desc">Found in the Internet Archive — risen from the dead.</p>
            <div className="graveyard__cards">
              {spirits.map((link) => (
                <Spirit key={link.url} link={link} />
              ))}
            </div>
          </div>
        )}

        {/* Alive links */}
        {alive.length > 0 && (
          <div className="graveyard__section">
            <h2 className="graveyard__section-title">
              <span className="graveyard__section-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true" focusable="false">
                  <circle cx="11" cy="11" r="9" fill="currentColor" opacity="0.85" />
                  <path d="M7 11l3 3 5-6" stroke="var(--color-bg)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              Living Links
              <span className="graveyard__section-count">({alive.length})</span>
            </h2>
            <ul className="graveyard__alive-list" aria-label={`${alive.length} alive links`}>
              {alive.map((link) => (
                <li key={link.url} className="graveyard__alive-item">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="graveyard__alive-link"
                    aria-label={`Alive link: ${link.url}`}
                  >
                    {link.label ? (
                      <>
                        <span className="graveyard__alive-label">{link.label}</span>
                        <span className="graveyard__alive-url">{link.url}</span>
                      </>
                    ) : (
                      <span className="graveyard__alive-url">{link.url}</span>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Unknown links */}
        {unknown.length > 0 && (
          <div className="graveyard__section">
            <h2 className="graveyard__section-title">
              <span className="graveyard__section-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true" focusable="false">
                  <circle cx="11" cy="11" r="9" fill="currentColor" opacity="0.6" />
                  <text x="11" y="16" textAnchor="middle" fontSize="13" fill="var(--color-bg)" fontWeight="bold">?</text>
                </svg>
              </span>
              Unknown Status
              <span className="graveyard__section-count">({unknown.length})</span>
            </h2>
            <ul className="graveyard__alive-list graveyard__unknown-list" aria-label={`${unknown.length} links with unknown status`}>
              {unknown.map((link) => (
                <li key={link.url} className="graveyard__alive-item">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="graveyard__alive-link"
                    aria-label={`Unknown status link: ${link.url}`}
                  >
                    {link.url}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Rewrite + export controls */}
      {links.length > 0 && !isChecking && (
        <div className="graveyard__actions">
          <div className="graveyard__rewrite-controls">
            <fieldset className="graveyard__mode-fieldset">
              <legend className="graveyard__mode-legend">Rewrite mode</legend>
              <label className="graveyard__radio-label">
                <input
                  type="radio"
                  name="rewrite-mode"
                  value="replace"
                  checked={mode === 'replace'}
                  onChange={() => setMode('replace')}
                  className="graveyard__radio"
                />
                <span className="graveyard__radio-text">Replace</span>
                <span className="graveyard__radio-hint">Swap dead URL with archive URL</span>
              </label>
              <label className="graveyard__radio-label">
                <input
                  type="radio"
                  name="rewrite-mode"
                  value="append"
                  checked={mode === 'append'}
                  onChange={() => setMode('append')}
                  className="graveyard__radio"
                />
                <span className="graveyard__radio-text">Append</span>
                <span className="graveyard__radio-hint">Keep original URL, add archive link</span>
              </label>
            </fieldset>
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleRewrite}
            >
              Rewrite Text
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={handleDownloadCsv}
              aria-label="Download results as CSV file"
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true" focusable="false">
                <path d="M7 1v8M4 6l3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M2 11h10v2H2v-2z" fill="currentColor" opacity="0.7" />
              </svg>
              Download CSV
            </button>
          </div>

          {rewriteOutput !== null && (
            <div className="graveyard__rewrite-output">
              <div className="graveyard__rewrite-output-header">
                <label htmlFor="rewrite-result" className="graveyard__output-label">
                  Rewritten text
                </label>
                <button
                  type="button"
                  className="btn btn--ghost btn--small"
                  onClick={handleCopy}
                  aria-label="Copy rewritten text to clipboard"
                >
                  Copy
                </button>
                {copyNotice && (
                  <span
                    className="graveyard__copy-notice"
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                  >
                    ✓ Copied!
                  </span>
                )}
              </div>
              <textarea
                id="rewrite-result"
                className="graveyard__output-textarea"
                readOnly
                value={rewriteOutput}
                rows={10}
                aria-label="Rewritten text with archive links"
              />
            </div>
          )}
        </div>
      )}
    </section>
  )
}
