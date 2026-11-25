# Implementation Plan: Lazarus Core

## Overview

Implement the full Lazarus link-checker application in TypeScript. The order follows the dependency chain: project scaffolding and shared types first, then each `src/lib/` module (tests written before implementation), then the Vercel serverless function, then React components, then app wiring, then accessibility polish and the README.

Every `src/lib/` module gets a sibling `*.test.ts` file using Vitest. Property-based tests use **fast-check**. Run `npm test` and `npm run typecheck` to validate each step.

---

## Tasks

- [x] 1. Scaffold project and shared types
  - Initialise Vite + React + TypeScript project (`npm create vite@latest lazarus -- --template react-ts`) if not already done; confirm `tsconfig.json` has `"strict": true`.
  - Install runtime dependency `fast-check` as a dev dependency (`npm install --save-dev fast-check`).
  - Create `src/lib/types.ts` containing all shared interfaces and types from the design: `StatusCategory`, `RewriteMode`, `LinkOccurrence`, `ExtractedLink`, `CheckRequest`, `CheckResponse`, `SoftFailResult`, `ArchiveResult`, `LinkResult`, `RewriteResult`, `CsvRow`.
  - Create the directory structure: `src/lib/`, `src/components/`, `api/lib/`, `samples/`, `public/`.
  - _Requirements: 1.1, 1.2, 1.4, 2.5, 2.6, 6.7_

- [x] 2. Link extraction — tests
  - [x] 2.1 Write unit tests for `src/lib/extract.ts`
    - Test Markdown inline links `[text](url)`.
    - Test Markdown reference-style links `[text][id]` with `[id]: url` definitions.
    - Test Markdown bare `http(s)://` URLs outside link syntax.
    - Test Markdown image links `![alt](url)`.
    - Test HTML `<a href>`, `<img src>`, `<link href>` extraction.
    - Test that `javascript:`, `mailto:`, `tel:`, `data:`, `place:` URLs are excluded.
    - Test plain-text URL extraction with whitespace boundaries.
    - Test trailing punctuation stripping (`.`, `,`, `)`, `]`).
    - Test bookmarks.html parsing including `place:` exclusion and label extraction.
    - Test deduplication: same URL twice → one entry with two offsets.
    - Test offset invariant: `input.slice(offset, offset + url.length) === url` for every occurrence.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 5.1, 5.2, 5.3_
  - [ ]* 2.2 Write property tests for `src/lib/extract.ts`
    - **Property 1: Offset Validity** — `fc.string()` as surrounding context; assert `input.slice(offset, offset + url.length) === url` for every returned occurrence.
    - **Validates: Requirements 2.5, 3.5, 4.3**
    - **Property 2: Non-HTTP Scheme Exclusion** — generate HTML with mixed schemes; assert only `http`/`https` appear in output.
    - **Validates: Requirements 3.4, 5.2**
    - **Property 3: Deduplication with Full Offset Retention** — repeated URLs; assert unique-count and total-occurrence-count invariants.
    - **Validates: Requirements 2.6**
    - **Property 4: Trailing Punctuation Stripped** — plain-text URL tokens with appended `.`, `,`, `)`, `]`; assert stripping.
    - **Validates: Requirements 4.2**
    - **Property 12: Line-Ending Independence** — same input with `\r\n` vs `\n`; assert identical URL sets.
    - **Validates: Requirements 16.2**

- [x] 3. Link extraction — implementation
  - [x] 3.1 Implement `src/lib/extract.ts`
    - Export `extractLinks(input: string, hint?: 'markdown' | 'html' | 'bookmarks' | 'plain'): ExtractedLink[]`.
    - Auto-detect format (bookmarks by DOCTYPE, HTML by `<html`/leading `<`, Markdown by common patterns, plain otherwise).
    - Markdown: two-pass (reference definitions map, then regex walk for `[text](url)`, `![alt](url)`, `[text][id]`, bare URLs).
    - HTML/bookmarks: use `DOMParser` to query `a[href]`, `img[src]`, `link[href]`; ignore non-http(s) schemes including `place:`.
    - Plain text: split on whitespace, strip trailing `.`, `,`, `)`, `]`.
    - Build a `Map<url, ExtractedLink>` for deduplication; populate `label` from link text / bookmark title.
    - Ensure offset invariant: every `occurrence.offset` satisfies `input.slice(offset, offset + url.length) === url`.
    - _Requirements: 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 5.1, 5.2, 5.3_

- [x] 4. Status classification — tests
  - [x] 4.1 Write unit tests for `src/lib/classify.ts`
    - HTTP 2xx without soft-fail → `alive`.
    - HTTP 2xx with `softFail.isSoftFail = true` → `wounded`.
    - HTTP 404, 410 → `dead`.
    - DNS failure, connection refused reason → `dead`.
    - HTTP 500–599 → `wounded`.
    - Timeout reason → `wounded`.
    - Redirect chain ≥ 6 hops → `wounded`.
    - Any unlisted HTTP status → `unknown`.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8_
  - [ ]* 4.2 Write property tests for `src/lib/classify.ts`
    - **Property 8: Status Classification Exhaustiveness** — `fc.integer({min: 0, max: 999})` × `fc.boolean()` for softFail; assert return value is one of `'alive' | 'dead' | 'wounded' | 'unknown'` and function never throws.
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8**

- [x] 5. Status classification — implementation
  - [x] 5.1 Implement `src/lib/classify.ts`
    - Export `classifyStatus(check: CheckResponse, softFail?: SoftFailResult): StatusCategory`.
    - Implement the full decision table from the design exactly; the function must be total (no uncovered case).
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8_

- [x] 6. Soft-fail detection — tests
  - [x] 6.1 Write unit tests for `src/lib/softfail.ts`
    - `<title>` containing `page not found` → `isSoftFail: true`.
    - `<h1>` containing `404` → `isSoftFail: true`.
    - Redirect from `/article/deep/path` to `/` → redirect-to-homepage flag.
    - Cross-domain redirect to shallower path → redirect-to-homepage flag.
    - HEAD-only response (no body) → no body-based flag; URL-pattern analysis only.
    - `<title>` with no matching keywords → `isSoftFail: false`.
    - `reason` string populated and non-empty when `isSoftFail: true`.
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5_
  - [ ]* 6.2 Write property tests for `src/lib/softfail.ts`
    - **Property 9: Soft-404 Keyword Detection** — `fc.oneof` over soft-404 keyword phrases placed in `<title>` and `<h1>`; assert `isSoftFail: true` and non-empty `reason`.
    - **Validates: Requirements 9.1, 9.4**

- [x] 7. Soft-fail detection — implementation
  - [x] 7.1 Implement `src/lib/softfail.ts`
    - Export `detectSoftFail(originalUrl, finalUrl, bodyHtml, contentType): SoftFailResult`.
    - Check 1: keyword scan of `<title>` and first `<h1>`/`<h2>` for `page not found`, `404`, `doesn't exist`, `no longer available`, `has been removed`.
    - Check 2: redirect-to-homepage detection (path `/`, `/index.html`, `/home`, `/home/` with original depth ≥ 2).
    - Check 3: cross-domain redirect to shallower path.
    - Return `{ isSoftFail: false }` when no checks fire; `{ isSoftFail: true, reason }` on first match.
    - Guard body-based checks behind `bodyHtml !== null` check.
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5_

- [x] 8. Checkpoint — lib foundation
  - Ensure all tests pass, ask the user if questions arise.

- [x] 9. Archive lookup — tests
  - [x] 9.1 Write unit tests for `src/lib/archive.ts` (mocked `fetch`)
    - Availability API hit first; CDX not called if Availability succeeds.
    - CDX called when Availability returns no snapshot.
    - Both fail → `{ snapshotUrl: null, snapshotDate: null }`.
    - Default timestamp = `currentDate − 1 year` as `YYYYMMDD`.
    - HTTP 429 with `Retry-After: 5` → waits 5 s before resuming (use fake timers).
    - HTTP 429 without `Retry-After` → waits 10 s.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.6, 10.7, 10.8_
  - [ ]* 9.2 Write property tests for `src/lib/archive.ts`
    - **Concurrency invariant** — mock fetch tracks in-flight count; `fc.array(fc.webUrl(), {minLength:1, maxLength:20})`; assert peak in-flight ≤ 4.
    - **Validates: Requirements 10.5**

- [x] 10. Archive lookup — implementation
  - [x] 10.1 Implement `src/lib/archive.ts`
    - Export `lookupArchive(url: string, hint?: string): Promise<ArchiveResult>`.
    - Step 1: Availability API with timestamp defaulting to `currentDate − 1 year`.
    - Step 2: CDX fallback; select the last row; parse 14-digit timestamp to ISO date.
    - Step 3: return null snapshot when both fail.
    - Module-level semaphore (counter + promise queue) limiting in-flight requests to 4.
    - On HTTP 429, pause all queued requests for `Retry-After` seconds (min 1, max 60; default 10 if absent).
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8_

- [x] 11. Text rewriting — tests
  - [x] 11.1 Write unit tests for `src/lib/rewrite.ts`
    - Replace mode: dead URL in plain text swapped with snapshot URL.
    - Append mode: `(archived: <snap>)` inserted after URL in plain text.
    - Markdown Replace: only URL inside `()` replaced.
    - Markdown Append: `[text](url) ([archived](snap))` output.
    - HTML Append: `<a href="snap">(archived)</a>` inserted after `</a>`.
    - URL with no snapshot → unchanged; added to `unresolved`.
    - Multiple occurrences of the same URL all rewritten.
    - _Requirements: 13.1, 13.2, 13.3, 14.1, 14.2, 14.3, 14.4, 14.5, 16.1, 16.3_
  - [ ]* 11.2 Write property tests for `src/lib/rewrite.ts`
    - **Property 10: Rewrite Preserves Non-URL Content** — arbitrary text with URLs; assert character positions outside replaced/annotated spans are unchanged.
    - **Validates: Requirements 13.3, 14.5, 16.1, 16.3**
    - **Property 11: Round-Trip Identity for All-Alive Inputs** — inputs where all links are alive; assert output === input for both modes.
    - **Validates: Requirements 16.1, 16.3**

- [x] 12. Text rewriting — implementation
  - [x] 12.1 Implement `src/lib/rewrite.ts`
    - Export `rewrite(input, links, mode): RewriteResult`.
    - Process substitutions in reverse offset order so earlier offsets stay valid.
    - Replace mode: swap URL span with `snapshotUrl` (for Markdown, replace only URL inside `()`).
    - Append mode: insert ` (archived: <snap>)` / Markdown `([archived](<snap>))` / HTML `<a href="snap">(archived)</a>`.
    - Collect URLs with no snapshot into `RewriteResult.unresolved`.
    - _Requirements: 13.1, 13.2, 13.3, 14.1, 14.2, 14.3, 14.4, 14.5, 16.1, 16.3_

- [x] 13. CSV report — tests
  - [x] 13.1 Write unit tests for `src/lib/report.ts`
    - Header row is first line with correct column order.
    - One row per unique URL.
    - `label` column empty when not available.
    - `snapshot_url` and `snapshot_date` empty when no snapshot.
    - RFC 4180: field with comma is quoted; `"` escaped as `""`.
    - File uses `\r\n` line endings.
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.7_
  - [ ]* 13.2 Write property tests for `src/lib/report.ts`
    - **Property 13: CSV RFC 4180 Round-Trip** — `fc.array(fc.record({url: fc.webUrl(), reason: fc.string(), ...}))` including strings with `,`, `"`, `\n`; parse with an RFC 4180 parser; assert round-trip field equality.
    - **Validates: Requirements 15.1, 15.2, 15.5**

- [x] 14. CSV report — implementation
  - [x] 14.1 Implement `src/lib/report.ts`
    - Export `generateCsv(links: LinkResult[]): string`.
    - Column order: `url, status, http_status, final_url, reason, snapshot_url, snapshot_date, label`.
    - RFC 4180 quoting: quote fields containing `,`, `"`, or newlines; escape `"` as `""`.
    - Use `\r\n` line endings throughout.
    - Return only the CSV string; filename responsibility belongs to the download trigger.
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.7_

- [x] 15. Checkpoint — lib modules complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 16. SSRF validation helper — tests
  - [x] 16.1 Write unit tests for `api/lib/validate.ts`
    - Non-`http:`/`https:` scheme → rejected.
    - Port 8080 → rejected; ports 80, 443, absent → accepted.
    - URL > 2,048 characters → rejected.
    - IP in `127.0.0.0/8` → blocked; `10.0.0.0/8` → blocked; `172.16.0.0/12` → blocked; `192.168.0.0/16` → blocked; `169.254.0.0/16` → blocked; `100.64.0.0/10` → blocked; `0.0.0.0/8` → blocked; `::1` → blocked; `fc00::/7` → blocked; `fe80::/10` → blocked; IPv4-mapped IPv6 `::ffff:127.0.0.1` → blocked.
    - Public IP (e.g. `8.8.8.8`) → not blocked.
    - Batch > 25 URLs → rejected.
    - _Requirements: 7.1, 7.2, 7.3, 7.4_
  - [ ]* 16.2 Write property tests for `api/lib/validate.ts`
    - **Property 6: SSRF URL Rejection** — arbitrary schemes and ports; assert all invalid ones rejected.
    - **Validates: Requirements 7.1, 7.2, 7.3**
    - **Property 7: Private IP Range Blocking** — `fc.ipV4()` and `fc.ipV6()`; blocked ranges return `true`, public addresses return `false`.
    - **Validates: Requirements 7.4**
    - **Property 5: Batch Size Invariant** — `fc.array(fc.webUrl(), {minLength:1, maxLength:500})`; batch count = `ceil(N/25)`; each batch ≤ 25.
    - **Validates: Requirements 6.1**

- [x] 17. SSRF validation helper — implementation
  - [x] 17.1 Implement `api/lib/validate.ts`
    - Export `validateUrl(url: string): { valid: boolean; reason?: string }`.
    - Layer 1: scheme must be `http` or `https`; port must be 80, 443, or absent; URL ≤ 2,048 characters.
    - Export `isPrivateIp(addr: string): boolean` using bitwise arithmetic on numeric IP representation; covers all blocked ranges including IPv4-mapped IPv6.
    - Export `validateBatch(urls: string[]): { valid: boolean; reason?: string }` — rejects batches > 25.
    - No network I/O in this module (pure validation logic only).
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 6.1, 6.8_

- [x] 18. Vercel serverless function — implementation
  - [x] 18.1 Implement `api/check.ts`
    - Import and use `validateUrl`, `isPrivateIp`, `validateBatch` from `api/lib/validate.ts`.
    - Layer 2: resolve hostname via `dns.promises.lookup({ all: true })`; call `isPrivateIp` on every resolved address; reject if any is private.
    - Issue `HEAD` request with 8-second timeout and `User-Agent: LazarusLinkChecker/1.0 (+https://<host>)` where host comes from `VERCEL_URL` env var (fallback: `lazarus.vercel.app`).
    - On 405/403/501 to HEAD, retry with `GET`; read at most 64 KB of body.
    - Manual redirect loop: extract `Location`, re-validate each hop through Layers 1 and 2; stop at 6th hop and mark Wounded.
    - Return only `{ url, status, httpStatus, finalUrl, reason }` per URL; never forward response body or headers.
    - Reject batches > 25 with HTTP 400; reject structural violations before any network activity.
    - `<deployed-host>` set from `VERCEL_URL`; fall back to `lazarus.vercel.app`.
    - _Requirements: 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 7.1, 7.2, 7.3, 7.4, 7.5_

- [x] 19. Checkpoint — API function and validation
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 20. InputPanel component
  - [ ] 20.1 Implement `src/components/InputPanel.tsx`
    - Textarea accepting pasted/typed Markdown, HTML, or plain text (up to 1,000,000 characters without truncation).
    - File-input drop zone for `bookmarks.html`; read file with the File API in-browser — no upload.
    - On submit, call `extractLinks(rawText)` and pass result to the app-level orchestrator via callback prop.
    - If no links found, display plain-language inline message: "No links found in your input."
    - On mount, check `typeof FileReader !== 'undefined'`; if unavailable, replace file UI with the message defined in Requirement 17.4.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 17.4_

- [ ] 21. Tombstone component
  - [ ] 21.1 Implement `src/components/Tombstone.tsx`
    - Props: `LinkResult` (status Dead or Wounded).
    - Display: original URL, HTTP status code or failure reason, `reason` from SoftFailDetector when present.
    - `aria-label` describing URL and status in plain English (e.g. "Dead link: https://example.com — HTTP 404").
    - Keyboard-focusable card; expand/collapse details via Enter/Space.
    - _Requirements: 11.2, 11.5, 12.1, 12.2_

- [ ] 22. Spirit component
  - [ ] 22.1 Implement `src/components/Spirit.tsx`
    - Props: `LinkResult` (status Dead or Wounded with a snapshot).
    - Display: original URL, Wayback snapshot URL as a clickable link, snapshot date formatted as `DD Month YYYY`.
    - `aria-label` (e.g. "Resurrected link: https://example.com — archived 12 March 2019").
    - _Requirements: 11.3, 12.2_

- [ ] 23. Graveyard component
  - [ ] 23.1 Implement `src/components/Graveyard.tsx`
    - Render summary count bar: Alive / Dead / Wounded / Unknown.
    - Render three sections: Tombstones (Dead/Wounded without snapshot), Spirits (Dead/Wounded with snapshot), Alive list (compact calm list).
    - Progress indicator showing `checked / total` while batches are in-flight.
    - `aria-live="polite"` region wrapping the tombstone/spirit sections for dynamic updates.
    - Rewrite-mode selector (Replace / Append radio buttons).
    - "Rewrite" button: calls `rewrite(input, links, mode)` from `src/lib/rewrite.ts` and shows output in read-only textarea.
    - "Copy to clipboard" button on the output area: writes to `navigator.clipboard.writeText`; shows brief visible + screen-reader notification on success.
    - "Download CSV" button: calls `generateCsv(links)` and triggers download as `lazarus-report-<YYYY-MM-DD>.csv`.
    - Each status MUST have a distinct text label and icon/shape (not colour alone).
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 12.3, 13.4, 13.5, 15.6_

- [ ] 24. App wiring and orchestration
  - [ ] 24.1 Implement `src/App.tsx` and browser-side orchestration
    - Accept `ExtractedLink[]` from `InputPanel`; build batches of ≤ 25 URLs (`ceil(N/25)` batches).
    - Send batches to `api/check.ts` with ≤ 4 in flight at a time (semaphore or `p-limit`-style concurrency).
    - On each batch response, pipe results through `classifyStatus` (with `detectSoftFail` where body is available) to produce `StatusCategory`.
    - For Dead or Wounded links, fan out to `lookupArchive` (honours its own ≤ 4 concurrency).
    - Assemble final `LinkResult[]` and pass to `Graveyard`.
    - On non-200 from `api/check.ts`: display plain-language error with retry button in a `role="alert"` region; keep partial results.
    - On fetch exception: display connectivity error message; keep partial results.
    - On unhandled rejection / `window.onerror`: catch, display plain-language banner, preserve computed results. Wrap `Graveyard` subtree in a React `ErrorBoundary`.
    - _Requirements: 1.4, 6.1, 6.9, 17.1, 17.2, 17.3, 17.5_

- [ ] 25. CSS and theme
  - [ ] 25.1 Write `src/index.css` and component CSS
    - Dark theme using CSS custom properties; high-contrast colours.
    - Colour-contrast ratio ≥ 4.5:1 between text and background for all status labels, URLs, and body copy (WCAG 2.1 AA).
    - `@media (prefers-reduced-motion: reduce)` block: set `animation: none`, `transition: none` for all animated elements.
    - Tombstone, Spirit, and Alive-list styles with distinct icons/shapes per status (not colour alone).
    - Spooky-but-readable aesthetic consistent with the product theme.
    - _Requirements: 11.5, 12.4, 12.5_

- [ ] 26. Checkpoint — components and app wiring
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 27. Accessibility audit and keyboard navigation
  - [ ] 27.1 Audit and fix keyboard navigation
    - Tab order covers every interactive element: Tombstone expand/collapse, Spirit snapshot link, rewrite buttons, copy button, download button, retry button.
    - Enter/Space activates focusable cards and buttons.
    - Verify `aria-label` and `aria-describedby` on every Tombstone and Spirit card.
    - Verify `aria-live="polite"` fires for dynamic result updates.
    - Verify `role="alert"` on error regions.
    - _Requirements: 12.1, 12.2, 12.3_

- [ ] 28. Sample inputs
  - [ ] 28.1 Create sample files in `samples/`
    - `samples/README-with-dead-links.md`: a realistic Markdown README containing a mix of alive, dead, and wounded links for judges to demo with.
    - `samples/bookmarks.html`: a realistic browser bookmarks export with varied link ages and statuses.
    - _Requirements: 1.1, 1.2, 5.1_

- [ ] 29. README
  - [ ] 29.1 Write `README.md`
    - What Lazarus does (one-paragraph summary aligned with the product definition).
    - How to run locally: `npm install`, `npm run dev`, `npm test`, `npm run typecheck`.
    - How to deploy to Vercel.
    - How Kiro was used: specs, steering files, hooks — brief honest account.
    - Attribution for the Internet Archive Wayback Machine API.
    - _Requirements: (project documentation — covers all 17 requirements indirectly)_

- [ ] 30. Final checkpoint — full suite
  - Run `npm test` and `npm run typecheck`; ensure all tests pass and there are no type errors. Ask the user if questions arise.

---

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability; all 17 requirements are covered.
- Checkpoints ensure incremental validation at logical breaks.
- Property-based tests (fast-check) validate universal correctness properties; unit tests cover specific examples and edge cases.
- `api/lib/validate.ts` is kept pure (no network I/O) so it can be unit-tested without a live server.
- The `Graveyard` subtree is wrapped in an `ErrorBoundary` for defence in depth alongside the top-level error handler.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "3.1"] },
    { "id": 3, "tasks": ["4.1"] },
    { "id": 4, "tasks": ["4.2", "5.1"] },
    { "id": 5, "tasks": ["6.1"] },
    { "id": 6, "tasks": ["6.2", "7.1"] },
    { "id": 7, "tasks": ["8"] },
    { "id": 8, "tasks": ["9.1"] },
    { "id": 9, "tasks": ["9.2", "10.1"] },
    { "id": 10, "tasks": ["11.1"] },
    { "id": 11, "tasks": ["11.2", "12.1"] },
    { "id": 12, "tasks": ["13.1"] },
    { "id": 13, "tasks": ["13.2", "14.1"] },
    { "id": 14, "tasks": ["15"] },
    { "id": 15, "tasks": ["16.1"] },
    { "id": 16, "tasks": ["16.2", "17.1"] },
    { "id": 17, "tasks": ["18.1"] },
    { "id": 18, "tasks": ["19"] },
    { "id": 19, "tasks": ["20.1"] },
    { "id": 20, "tasks": ["21.1", "22.1"] },
    { "id": 21, "tasks": ["23.1"] },
    { "id": 22, "tasks": ["24.1"] },
    { "id": 23, "tasks": ["25.1"] },
    { "id": 24, "tasks": ["26"] },
    { "id": 25, "tasks": ["27.1"] },
    { "id": 26, "tasks": ["28.1", "29.1"] },
    { "id": 27, "tasks": ["30"] }
  ]
}
```
