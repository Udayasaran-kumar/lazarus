import React, { useCallback, useState } from 'react'
import { InputPanel } from './components/InputPanel'
import { Graveyard } from './components/Graveyard'
import { ErrorBoundary } from './components/ErrorBoundary'
import { classifyStatus } from './lib/classify'
import { detectSoftFail } from './lib/softfail'
import { lookupArchive } from './lib/archive'
import type { CheckBatchResponse, CheckResponse, ExtractedLink, LinkResult } from './lib/types'

// ---------------------------------------------------------------------------
// Semaphore helpers for API batch concurrency (≤ 4 in-flight at once)
// ---------------------------------------------------------------------------

function makeSemaphore(limit: number) {
  let active = 0
  const queue: Array<() => void> = []

  function acquire(): Promise<void> {
    if (active < limit) {
      active++
      return Promise.resolve()
    }
    return new Promise<void>((resolve) => queue.push(resolve))
  }

  function release(): void {
    const next = queue.shift()
    if (next) {
      next()
    } else {
      active--
    }
  }

  return { acquire, release }
}

// ---------------------------------------------------------------------------
// Batch helper: split an array into chunks of `size`
// ---------------------------------------------------------------------------

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size))
  }
  return out
}

// ---------------------------------------------------------------------------
// App state
// ---------------------------------------------------------------------------

type AppPhase = 'input' | 'checking' | 'done'

interface ApiError {
  message: string
  batchIndex?: number
}

export default function App(): React.ReactElement {
  const [phase, setPhase] = useState<AppPhase>('input')
  const [rawInput, setRawInput] = useState('')
  const [links, setLinks] = useState<LinkResult[]>([])
  const [checked, setChecked] = useState(0)
  const [total, setTotal] = useState(0)
  const [errors, setErrors] = useState<ApiError[]>([])

  // global unhandled rejection guard
  React.useEffect(() => {
    const handler = (e: PromiseRejectionEvent): void => {
      console.error('[Lazarus] Unhandled rejection', e.reason)
    }
    window.addEventListener('unhandledrejection', handler)
    const errHandler = (e: ErrorEvent): void => {
      console.error('[Lazarus] Global error', e.message)
    }
    window.addEventListener('error', errHandler)
    return () => {
      window.removeEventListener('unhandledrejection', handler)
      window.removeEventListener('error', errHandler)
    }
  }, [])

  const startCheck = useCallback(async (extracted: ExtractedLink[], raw: string) => {
    setRawInput(raw)
    setPhase('checking')
    setErrors([])
    setLinks([])
    setChecked(0)
    setTotal(extracted.length)

    const batches = chunk(extracted, 25)
    const sem = makeSemaphore(4)

    // Build initial LinkResult stubs so we can update them in-place
    const resultMap = new Map<string, LinkResult>()
    for (const e of extracted) {
      resultMap.set(e.url, {
        url: e.url,
        label: e.label,
        status: 'unknown',
        httpStatus: null,
        finalUrl: e.url,
        occurrences: e.occurrences,
      })
    }

    const batchPromises = batches.map((batch, batchIdx) =>
      sem.acquire().then(async () => {
        try {
          let response: Response
          const urls = batch.map((l) => l.url)

          try {
            response = await fetch('/api/check', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ urls }),
            })
          } catch (networkErr) {
            // No server reachable in dev or network offline
            const isDevLikely =
              window.location.hostname === 'localhost' ||
              window.location.hostname === '127.0.0.1'
            const msg = isDevLikely
              ? `Batch ${batchIdx + 1}: /api/check is not reachable. Run the Vercel dev server or deploy to check links server-side.`
              : `Batch ${batchIdx + 1}: Network error — ${networkErr instanceof Error ? networkErr.message : 'unknown'}`
            setErrors((prev) => [...prev, { message: msg, batchIndex: batchIdx }])
            setChecked((n) => n + batch.length)
            return
          }

          if (!response.ok) {
            const text = await response.text().catch(() => '')
            setErrors((prev) => [
              ...prev,
              {
                message: `Batch ${batchIdx + 1}: Server returned ${response.status}${text ? ` — ${text.slice(0, 200)}` : ''}.`,
                batchIndex: batchIdx,
              },
            ])
            setChecked((n) => n + batch.length)
            return
          }

          const data = (await response.json().catch(() => null)) as CheckBatchResponse | null
          const checkResults: CheckResponse[] | undefined = data?.results
          if (!Array.isArray(checkResults)) {
            setErrors((prev) => [
              ...prev,
              { message: `Batch ${batchIdx + 1}: The link checker sent an unexpected reply.`, batchIndex: batchIdx },
            ])
            setChecked((n) => n + batch.length)
            return
          }

          // Process each result
          const archiveTasks: Promise<void>[] = []

          for (const cr of checkResults) {
            const existing = resultMap.get(cr.url)
            if (!existing) continue

            // The URL-based checks (redirect to a home page, cross-domain redirect
            // to a shallower path) need no page body, so always run them.
            const softFail = detectSoftFail(cr.url, cr.finalUrl, cr.bodyHtml ?? null, '')

            const classified = classifyStatus(cr, softFail)
            // Trust the server's soft-404 verdict: it saw the page, the browser did not.
            const status = classified === 'alive' && cr.status === 'wounded' ? 'wounded' : classified

            const updated: LinkResult = {
              ...existing,
              status,
              httpStatus: cr.httpStatus,
              finalUrl: cr.finalUrl,
              reason: cr.reason,
              softFail,
            }
            resultMap.set(cr.url, updated)

            if (status === 'dead' || status === 'wounded') {
              archiveTasks.push(
                lookupArchive(cr.url).then((archive) => {
                  const r = resultMap.get(cr.url)
                  if (r) {
                    resultMap.set(cr.url, { ...r, archive })
                  }
                })
              )
            }
          }

          await Promise.all(archiveTasks)
          setChecked((n) => n + batch.length)

          // Push current snapshot of results
          setLinks(Array.from(resultMap.values()))
        } catch (err) {
          // Never leave the progress bar stuck: report the batch and move on.
          setErrors((prev) => [
            ...prev,
            {
              message: `Batch ${batchIdx + 1}: Something went wrong while checking (${err instanceof Error ? err.message : 'unknown error'}).`,
              batchIndex: batchIdx,
            },
          ])
          setChecked((n) => n + batch.length)
        } finally {
          sem.release()
        }
      })
    )

    await Promise.all(batchPromises)
    setLinks(Array.from(resultMap.values()))
    setPhase('done')
  }, [])

  function handleReset(): void {
    setPhase('input')
    setLinks([])
    setErrors([])
    setChecked(0)
    setTotal(0)
    setRawInput('')
  }

  const isChecking = phase === 'checking'

  return (
    <div className="app">
      {/* Header */}
      <header className="app__header" role="banner">
        <div className="app__header-inner">
          <div className="app__logo" aria-hidden="true">
            {/* Lazarus candle / resurrection flame */}
            <svg width="36" height="40" viewBox="0 0 36 40" fill="none" aria-hidden="true" focusable="false">
              <rect x="13" y="26" width="10" height="12" rx="2" fill="var(--color-bone)" opacity="0.7" />
              <path
                d="M18 26 C14 26 10 23 10 18 C10 13 14 10 16 7 C16 11 18 12.5 18 12.5 C18 12.5 20 10.5 19 6 C22 8 26 12 26 18 C26 23 22 26 18 26Z"
                fill="var(--color-spirit)"
              />
              <path
                d="M18 23 C16.5 23 15 21.5 15 19.5 C15 17.5 16.5 16.5 18 16.5 C18 17.5 19 18.5 19 18.5 C19 18.5 20.5 17.5 20 15.5 C21.5 17 22 19 22 19.5 C22 21.5 20.5 23 18 23Z"
                fill="var(--color-bg)"
                opacity="0.4"
              />
            </svg>
          </div>
          <div className="app__header-text">
            <h1 className="app__title">Lazarus</h1>
            <p className="app__tagline">Bring dead links back to life</p>
          </div>
        </div>
      </header>

      <main className="app__main" id="main-content">
        {/* Skip to main content link */}
        <a href="#main-content" className="skip-link">Skip to main content</a>

        {/* Error banner */}
        {errors.length > 0 && (
          <div className="app__error-banner" role="alert" aria-live="assertive">
            <strong>Some batches could not be checked:</strong>
            <ul className="app__error-list">
              {errors.map((e, i) => (
                <li key={i}>{e.message}</li>
              ))}
            </ul>
            {phase === 'done' && (
              <button
                type="button"
                className="btn btn--ghost btn--small"
                onClick={handleReset}
              >
                Start over
              </button>
            )}
          </div>
        )}

        {/* Input phase */}
        {phase === 'input' && (
          <InputPanel onLinks={startCheck} disabled={isChecking} />
        )}

        {/* Results phase */}
        {(phase === 'checking' || phase === 'done') && (
          <>
            <ErrorBoundary>
              <Graveyard
                links={links}
                rawInput={rawInput}
                checked={checked}
                total={total}
                isChecking={isChecking}
              />
            </ErrorBoundary>
            {phase === 'done' && (
              <div className="app__done-actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={handleReset}
                  aria-label="Check a new set of links"
                >
                  ← Check new links
                </button>
              </div>
            )}
          </>
        )}
      </main>

      <footer className="app__footer" role="contentinfo">
        <p>
          Archive snapshots from the{' '}
          <a
            href="https://web.archive.org"
            target="_blank"
            rel="noopener noreferrer"
          >
            Internet Archive Wayback Machine
          </a>
          .
        </p>
        <p className="app__footer-note">No data is stored. Everything runs in your browser.</p>
      </footer>
    </div>
  )
}
