# Design Document

## Overview

Lazarus is a browser-first link-health tool. The user provides text (Markdown, HTML, plain text, or a `bookmarks.html` export); Lazarus extracts every `http(s)` URL, checks each one for liveness, searches the Internet Archive for snapshots of dead or wounded links, and returns the original text with dead links replaced or annotated, plus a downloadable CSV report.

The design has two runtime boundaries:

1. **Browser** — all parsing, classification, archive lookup, rewriting, and CSV generation run as pure TypeScript modules inside the user's browser. No user data leaves the browser except the batched URL list sent to the check function.
2. **Vercel serverless function** (`api/check.ts`) — receives batches of up to 25 URLs, performs SSRF-safe HTTP status checks on behalf of the browser (which cannot read cross-origin HTTP status codes), and returns only sanitised status metadata.

This keeps the server thin, stateless, and free of user content.

---

## Architecture

### Data Flow

```mermaid
flowchart TD
    A[User: paste text / drop bookmarks.html] --> B[InputPanel]
    B --> C[LinkExtractor\nsrc/lib/extract.ts]
    C --> D[Batch Builder\nbrowser]
    D --> E[api/check.ts\nVercel function]
    E -->|SSRF validation\nDNS pre-check| F[External URLs]
    F --> E
    E -->|{url, status, httpStatus, finalUrl, reason}| D
    D --> G[StatusClassifier\nsrc/lib/classify.ts]
    G --> H{Dead or Wounded?}
    H -->|yes| I[ArchiveLookup\nsrc/lib/archive.ts]
    I -->|≤4 parallel| J[Wayback Availability API]
    I -->|fallback| K[Wayback CDX API]
    H -->|no| L[GraveyardUI\nsrc/components/]
    I --> L
    L --> M[Rewriter\nsrc/lib/rewrite.ts]
    M --> N[Rewritten text output]
    L --> O[ReportGenerator\nsrc/lib/report.ts]
    O --> P[CSV download]
```

### Module Boundaries

| Layer | Location | Runs in |
|---|---|---|
| Input + file reading | `src/components/InputPanel` | Browser |
| Link extraction | `src/lib/extract.ts` | Browser |
| Batch HTTP checking | `api/check.ts` | Vercel (Node) |
| Status classification | `src/lib/classify.ts` | Browser |
| Soft-404 detection | `src/lib/softfail.ts` | Browser |
| Archive lookup | `src/lib/archive.ts` | Browser |
| Text rewriting | `src/lib/rewrite.ts` | Browser |
| CSV generation | `src/lib/report.ts` | Browser |
| Results display | `src/components/` | Browser |

### Parallelism Budget

- Batch requests to `api/check.ts`: **≤ 4 in flight** at any time.
- Wayback API requests: **≤ 4 in flight** at any time.
- These two pools are independent; total outbound concurrency from the browser is therefore ≤ 8 at peak.

---

## Components and Interfaces

### InputPanel (`src/components/InputPanel.tsx`)

Accepts user input through two paths:

1. **Textarea** — user pastes or types Markdown, HTML, or plain text.
2. **File input / drop zone** — user drops or selects a `bookmarks.html` file, which is read with the File API entirely in the browser (no upload).

On submit the component calls `extractLinks(rawText)` and passes the result to the app-level orchestrator. If no links are found, it shows a plain-language "no links found" message inline.

### Graveyard (`src/components/Graveyard.tsx`)

Top-level results container. Renders a summary count bar (Alive / Dead / Wounded / Unknown) and three sections:

- **Tombstones** — Dead and Wounded links without a snapshot.
- **Spirits** — Dead and Wounded links that have been resurrected via a Wayback snapshot.
- **Alive list** — Alive links in a compact, calm list.

Includes a progress indicator while batches are in-flight, an ARIA live region (`aria-live="polite"`) for dynamic updates, and the rewrite-mode selector plus download controls.

### Tombstone (`src/components/Tombstone.tsx`)

Renders one dead or wounded link card. Displays: original URL, HTTP status code or failure reason, and the `reason` string from the SoftFailDetector when present. Each card has an `aria-label` describing the URL and status in plain English.

### Spirit (`src/components/Spirit.tsx`)

Renders one resurrected link card. Displays: original URL, Wayback snapshot URL as a clickable link, and the snapshot date formatted as `DD Month YYYY`. Each card has an `aria-label`.

---

## Data Models

```typescript
// ── Core status taxonomy ──────────────────────────────────────────────

type StatusCategory = 'alive' | 'dead' | 'wounded' | 'unknown';

type RewriteMode = 'replace' | 'append';

// ── Link extraction ───────────────────────────────────────────────────

/** One occurrence of a URL in the original input. */
interface LinkOccurrence {
  url: string;
  /** Byte offset of the first character of the URL in the raw input string. */
  offset: number;
}

/** Deduplicated URL with all its occurrences. */
interface ExtractedLink {
  url: string;
  /** Every offset where this URL appears in the raw input. */
  occurrences: LinkOccurrence[];
  /** Bookmark title / link text, populated only when available (bookmarks.html, Markdown link text). */
  label?: string;
}

// ── Check function contract ───────────────────────────────────────────

/** Request body sent to api/check.ts. */
interface CheckRequest {
  urls: string[]; // 1–25 items
}

/** Per-URL result returned by api/check.ts. */
interface CheckResponse {
  url: string;
  /** Normalised status category — preliminary, before soft-404 refinement. */
  status: StatusCategory;
  /** Raw HTTP status code (0 for DNS/connection failures). */
  httpStatus: number;
  /** Final URL after any redirects the server followed. */
  finalUrl: string;
  /** Human-readable failure description when status is not alive. */
  reason: string;
}

// ── Soft-fail detector ────────────────────────────────────────────────

interface SoftFailResult {
  isSoftFail: boolean;
  /** Populated when isSoftFail is true. Example: "Soft 404: title contains 'Page not found'" */
  reason?: string;
}

// ── Archive lookup ────────────────────────────────────────────────────

interface ArchiveResult {
  url: string;
  /** Wayback snapshot URL, e.g. https://web.archive.org/web/20190312120000/https://example.com/page */
  snapshotUrl: string | null;
  /** ISO date string of the snapshot, e.g. "2019-03-12". Null when no snapshot found. */
  snapshotDate: string | null;
}

// ── Unified per-link result (after all checks complete) ───────────────

interface LinkResult {
  url: string;
  label?: string;
  status: StatusCategory;
  httpStatus: number;
  finalUrl: string;
  reason: string;
  /** Populated for Dead and Wounded links after archive lookup. */
  archive: ArchiveResult | null;
  /** All offsets of this URL in the original input. */
  occurrences: LinkOccurrence[];
}

// ── Rewriter ──────────────────────────────────────────────────────────

interface RewriteResult {
  text: string;
  /** URLs that could not be replaced because no snapshot was found. */
  unresolved: string[];
}

// ── CSV report ────────────────────────────────────────────────────────

/** Column order: url, status, http_status, final_url, reason, snapshot_url, snapshot_date, label */
interface CsvRow {
  url: string;
  status: StatusCategory;
  http_status: number;
  final_url: string;
  reason: string;
  snapshot_url: string;
  snapshot_date: string;
  label: string;
}
```

---

## api/check.ts Contract

### Request

```
POST /api/check
Content-Type: application/json

{ "urls": ["https://example.com/page", ...] }  // 1–25 items
```

Requests with more than 25 URLs receive `HTTP 400` immediately.

### Response (success)

```
HTTP 200
Content-Type: application/json

{
  "results": [
    {
      "url": "https://example.com/page",
      "status": "dead",
      "httpStatus": 404,
      "finalUrl": "https://example.com/page",
      "reason": "HTTP 404"
    },
    ...
  ]
}
```

### Response (error)

```
HTTP 400  { "error": "Batch size exceeds limit of 25 URLs" }
HTTP 400  { "error": "Invalid URL: <url>" }
HTTP 500  { "error": "Internal error" }
```

### SSRF Protection Layers

The function applies validations in this order. Any failure short-circuits and returns `HTTP 400` for that URL (or for the whole batch if it is a structural violation).

#### Layer 1 — Syntactic URL validation

Before any network activity:

1. Parse the URL; reject if scheme is not `http:` or `https:`.
2. Reject if the explicit port is anything other than 80, 443, or absent.
3. Reject if the URL string exceeds 2,048 characters.

#### Layer 2 — DNS pre-resolution and private-range blocking

Resolve the hostname to all its IP addresses using `dns.promises.lookup` with `all: true`. Reject if **any** resolved address falls within:

| Range | Description |
|---|---|
| `127.0.0.0/8` | Loopback |
| `10.0.0.0/8` | Private class A |
| `172.16.0.0/12` | Private class B |
| `192.168.0.0/16` | Private class C |
| `169.254.0.0/16` | Link-local |
| `100.64.0.0/10` | Carrier-grade NAT |
| `0.0.0.0/8` | "This" network |
| `::1` | IPv6 loopback |
| `fc00::/7` | IPv6 unique-local |
| `fe80::/10` | IPv6 link-local |
| IPv4-mapped IPv6 `::ffff:0:0/96` | IPv4 in IPv6 |

The check uses bitwise arithmetic on the numeric representation of each address; it does not rely on library allow/deny lists.

#### Layer 3 — HTTP request with manual redirect handling

```
HEAD <url>
  User-Agent: LazarusLinkChecker/1.0 (+https://<deployed-host>)
  Timeout: 8 seconds
```

**HEAD → GET fallback:** if the server responds with `405`, `403`, or `501`, re-issue as `GET`. Read at most **64 KB** of the response body (used only for the soft-404 signal — the body is never forwarded to the browser).

**Manual redirect loop:** do not let the HTTP client follow redirects automatically. On a `3xx` response:

1. Extract the `Location` header value.
2. Apply Layer 1 and Layer 2 validation to the redirect target.
3. Increment the hop counter; if it reaches **6**, mark the URL as Wounded and stop.
4. Issue the next request to the validated target.

Each hop counts against the 8-second per-URL timeout (the timer is not reset per hop).

#### Layer 4 — Response sanitisation

The function returns only `{ url, status, httpStatus, finalUrl, reason }`. Response bodies, cookies, and headers from the target server are discarded before the function replies to the browser.

### HEAD-with-GET-fallback Decision Table

| Server response | Action |
|---|---|
| `2xx` | Record as candidate Alive; return `finalUrl` |
| `3xx` | Follow redirect (up to 5 hops); re-validate each hop |
| `4xx` (except 405, 403) | Record as Dead (404/410) or Wounded (other 4xx) |
| `405`, `403`, `501` to HEAD | Retry with GET |
| `5xx` | Record as Wounded |
| Connection error / DNS fail | Record as Dead |
| Timeout | Record as Unknown |
| `405`, `403`, `501` to GET too | Record as Unknown |

### User-Agent

```
LazarusLinkChecker/1.0 (+https://<deployed-host>)
```

`<deployed-host>` is set from the `VERCEL_URL` environment variable at startup; if absent, it falls back to `lazarus.vercel.app`.

---

## Module Responsibilities

### `src/lib/extract.ts` — LinkExtractor

**Exports:** `extractLinks(input: string, hint?: 'markdown' | 'html' | 'bookmarks' | 'plain'): ExtractedLink[]`

The function auto-detects format when `hint` is omitted (bookmarks.html is detected by the presence of `<!DOCTYPE NETSCAPE-Bookmark-file-1>`; HTML by `<html` or a leading `<`; Markdown by common syntax patterns; otherwise plain text).

**Markdown extraction** uses a two-pass approach:
1. Collect reference definitions `[id]: url` into a map.
2. Walk the string with a regex that matches `[text](url)`, `![alt](url)`, `[text][id]` (resolved against the map), and bare `http(s)://` tokens not inside link syntax.

**HTML / bookmarks.html extraction** parses the string with the browser's `DOMParser` (or a lightweight HTML parser on the server if ever called server-side), then queries `a[href]`, `img[src]`, `link[href]` attributes. Ignores `javascript:`, `mailto:`, `tel:`, `data:`, `place:` schemes.

**Plain-text extraction** splits on whitespace, then for each token starting with `http://` or `https://` strips trailing punctuation (`.`, `,`, `)`, `]`) that is not part of the URL.

**Deduplication:** builds a `Map<url, ExtractedLink>` to collect all offsets; returns `Array.from(map.values())`.

**Offset invariant:** every returned `occurrence.offset` satisfies `input.slice(offset, offset + url.length) === url`.

---

### `src/lib/classify.ts` — StatusClassifier

**Exports:** `classifyStatus(check: CheckResponse, softFail?: SoftFailResult): StatusCategory`

Pure function. Decision table:

| Condition | Status |
|---|---|
| `httpStatus` 200–299 and `softFail.isSoftFail` is false | `alive` |
| `httpStatus` 404 or 410 | `dead` |
| `check.reason` indicates DNS failure or connection refused | `dead` |
| `softFail.isSoftFail` is true | `wounded` |
| `httpStatus` 500–599 | `wounded` |
| `check.reason` indicates timeout | `wounded` |
| Redirect chain exceeds 5 hops | `wounded` |
| Anything else | `unknown` |

The function is **total**: it must return one of the four values for every possible input, with no uncovered case falling through.

---

### `src/lib/softfail.ts` — SoftFailDetector

**Exports:**
```typescript
detectSoftFail(
  originalUrl: string,
  finalUrl: string,
  bodyHtml: string | null,
  contentType: string | null
): SoftFailResult
```

Three independent checks applied in order; first match wins:

1. **Keyword scan** (requires `bodyHtml !== null` and `contentType` indicates HTML): parse the `<title>` and first `<h1>`/`<h2>` from `bodyHtml`. If any contain case-insensitive matches for `page not found`, `404`, `doesn't exist`, `no longer available`, `has been removed`, flag as soft-404.

2. **Redirect-to-homepage check**: parse `finalUrl` path. If the final URL's domain differs from the original URL's domain, or if the path is `/`, `/index.html`, `/home`, or `/home/`, and the original URL had a path depth ≥ 2, flag as redirect-to-homepage.

3. **Cross-domain redirect check**: if `finalUrl` host differs from `originalUrl` host and the final path depth is shallower than the original path depth, flag as redirect-to-homepage.

Returns `{ isSoftFail: false }` when no checks fire, or `{ isSoftFail: true, reason: "..." }` with a human-readable reason string.

---

### `src/lib/archive.ts` — ArchiveLookup

**Exports:** `lookupArchive(url: string, hint?: string): Promise<ArchiveResult>`

**Step 1 — Availability API:**
```
GET https://archive.org/wayback/available?url=<url>&timestamp=<YYYYMMDD>
```
`timestamp` defaults to `currentDate - 1 year` expressed as `YYYYMMDD`. If the response contains `archived_snapshots.closest.available === true`, record the `url` and parse the `timestamp` field (`YYYYMMDDHHMMSS`) into an ISO date.

**Step 2 — CDX fallback** (when Step 1 returns no snapshot):
```
GET https://web.archive.org/cdx/search/cdx?url=<url>&output=json&filter=statuscode:200&limit=-5
```
The CDX response is a JSON array where row `[0]` is the header and rows `[1..n]` are results. Fields in order: `urlkey, timestamp, original, mimetype, statuscode, digest, length`. Select the last row (most recent result). Format `timestamp` (14-digit `YYYYMMDDHHMMSS`) into an ISO date string.

**Step 3 — No snapshot:** return `{ url, snapshotUrl: null, snapshotDate: null }`.

**Concurrency control:** a module-level semaphore limits in-flight requests to **4**. Callers acquire a slot, make their request, then release. The semaphore is a simple counter with a promise queue.

**Rate-limit handling (HTTP 429):**
- On 429, read `Retry-After` header (interpreted as seconds).
- Pause **all queued requests** for `Retry-After` seconds (minimum 1, maximum 60).
- If `Retry-After` is absent, wait **10 seconds**.
- After the pause, resume from the queue.

---

### `src/lib/rewrite.ts` — Rewriter

**Exports:**
```typescript
rewrite(
  input: string,
  links: LinkResult[],
  mode: RewriteMode
): RewriteResult
```

Operates on the `occurrences` array of each `LinkResult`. Processes substitutions in **reverse offset order** (highest offset first) so that earlier offsets remain valid after each edit.

**Replace mode:** for each occurrence of a dead/wounded link that has a snapshot, replace `input.slice(offset, offset + url.length)` with `snapshotUrl`. For Markdown inline links `[text](url)`, replaces only the URL portion inside the parentheses.

**Append mode:**
- Plain text: appends ` (archived: <snapshotUrl>)` after the URL token.
- Markdown `[text](url)`: produces `[text](url) ([archived](<snapshotUrl>))`.
- HTML `<a href="url">text</a>`: inserts ` <a href="<snapshotUrl>">(archived)</a>` immediately after the closing `</a>`.

**No-snapshot pass-through:** URLs with `archive === null` or `archive.snapshotUrl === null` are left unchanged. These are collected in `RewriteResult.unresolved`.

**Invariant:** all characters outside replaced/annotated URL spans are identical to the original input (verified by unit tests comparing the non-URL segments of output to the corresponding segments of input).

---

### `src/lib/report.ts` — ReportGenerator

**Exports:** `generateCsv(links: LinkResult[]): string`

Produces a UTF-8 CSV string with header row:
```
url,status,http_status,final_url,reason,snapshot_url,snapshot_date,label
```

**RFC 4180 quoting:** a field value is quoted if it contains a comma, a double-quote character, or a line break. Within quoted fields, `"` is escaped as `""`. The file uses `\r\n` line endings per RFC 4180.

**Filename convention** (`lazarus-report-<YYYY-MM-DD>.csv`) is applied by the download trigger in the GraveyardUI component, not by this module. The module returns only the CSV string.

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Offset Validity

*For any* input string and any `LinkOccurrence` returned by `extractLinks`, the substring of the input at that occurrence's offset with the occurrence's URL length equals the URL exactly.

**Validates: Requirements 2.5, 3.5, 4.3**

---

### Property 2: Non-HTTP Scheme Exclusion

*For any* input string containing URLs with `javascript:`, `mailto:`, `tel:`, `data:`, or `place:` schemes mixed with valid `http(s)` URLs, `extractLinks` returns only URLs whose scheme is `http` or `https`.

**Validates: Requirements 3.4, 5.2**

---

### Property 3: Deduplication with Full Offset Retention

*For any* input string containing N distinct URLs with arbitrary repetition, `extractLinks` returns exactly N `ExtractedLink` entries (one per unique URL), and the total number of `occurrences` entries across all returned links equals the total number of URL occurrences in the input.

**Validates: Requirements 2.6**

---

### Property 4: Trailing Punctuation Stripped from Plain-Text URLs

*For any* plain-text URL token followed immediately by one of `.`, `,`, `)`, `]`, `extractLinks` strips that trailing character from the URL and the returned URL does not end with that character (unless it was already part of the original URL path).

**Validates: Requirements 4.2**

---

### Property 5: Batch Size Invariant

*For any* list of N extracted URLs (N > 0), the browser batch-builder produces `ceil(N / 25)` batches and every batch contains between 1 and 25 URLs inclusive.

**Validates: Requirements 6.1**

---

### Property 6: SSRF URL Rejection

*For any* URL whose scheme is not `http` or `https`, or whose explicit port is not 80 or 443, or whose length exceeds 2,048 characters, the SSRF validator rejects it and returns a validation error rather than a resolved IP address.

**Validates: Requirements 7.1, 7.2, 7.3**

---

### Property 7: Private IP Range Blocking

*For any* IP address that falls within the blocked ranges (loopback, private, link-local, CGN, reserved IPv6, IPv4-mapped IPv6), the IP-range checker returns `true` (blocked), and *for any* IP address outside all blocked ranges it returns `false`.

**Validates: Requirements 7.4**

---

### Property 8: Status Classification Exhaustiveness

*For any* combination of `httpStatus` (integer 0–999) and `softFail` flag, `classifyStatus` returns one of exactly the four values `'alive' | 'dead' | 'wounded' | 'unknown'` and never throws.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8**

---

### Property 9: Soft-404 Keyword Detection

*For any* HTML response body whose `<title>` or first heading element contains one of the soft-404 keyword phrases, `detectSoftFail` returns `isSoftFail: true` with a non-empty `reason` string.

**Validates: Requirements 9.1, 9.4**

---

### Property 10: Rewrite Preserves Non-URL Content

*For any* input text and any set of URL substitutions (Replace or Append mode), the output from `rewrite` agrees with the input at every character position that is not part of a replaced or annotated URL span.

**Validates: Requirements 13.3, 14.5, 16.1, 16.3**

---

### Property 11: Round-Trip Identity for All-Alive Inputs

*For any* input text in which every extracted URL is classified Alive (no substitutions), `rewrite(input, links, 'replace')` and `rewrite(input, links, 'append')` both return a string byte-for-byte identical to `input`.

**Validates: Requirements 16.1, 16.3**

---

### Property 12: Line-Ending Independence

*For any* input text, `extractLinks` returns the same set of URL strings when the input uses `\r\n` line endings as when it uses `\n` line endings.

**Validates: Requirements 16.2**

---

### Property 13: CSV RFC 4180 Round-Trip

*For any* array of `LinkResult` objects, the CSV string produced by `generateCsv` can be parsed by an RFC 4180-compliant parser and yields the same field values as the original array (after empty-string defaults for null fields), including field values that themselves contain commas, double-quotes, or newlines.

**Validates: Requirements 15.1, 15.2, 15.5**

---

## Error Handling

### Network Failures (Browser → api/check.ts)

| Situation | Behaviour |
|---|---|
| Non-200 HTTP status from `api/check.ts` (e.g. 429, 500) | Display plain-language message: "Link checker returned an error — [reason]. [Retry] button." Partial results already shown remain visible. |
| Fetch exception (no network, DNS failure for the function itself) | Display: "Could not reach the link checker. Check your connection and [retry]." Partial results stay. |
| Batch partially fails (some URLs error, others succeed) | Mark failed URLs as Unknown; continue displaying successful results. Never clear the graveyard on a partial failure. |

Error messages are set in the React state, displayed in an inline `role="alert"` region, and never cause a blank screen.

### Wayback API Errors (Browser → archive.org)

| Situation | Behaviour |
|---|---|
| Network error on Availability or CDX request | Mark URL `archive: null`; log to `console.error`. GraveyardUI shows the Tombstone without archive information rather than an error overlay. |
| HTTP 429 | Pause all queued archive requests; wait `Retry-After` seconds (default 10 s if header absent); resume. |
| HTTP 5xx from archive.org | Treat as "no snapshot"; log and continue. |

### Unhandled JavaScript Exceptions

A top-level `window.onerror` and a `window.addEventListener('unhandledrejection', ...)` handler catch any uncaught error. The handler:
1. Logs the error to `console.error`.
2. Sets a React error-state variable that renders a plain-language banner: "Something went wrong. [error.message]. Results up to this point are shown below."
3. Never removes already-rendered results.

This replaces the need for a React `ErrorBoundary` class, though one is also added around the `GraveyardUI` subtree for defence in depth.

### File API Unavailability

On mount, `InputPanel` checks `typeof FileReader !== 'undefined'`. If unavailable, the file-upload UI is replaced with the message: "Your browser does not support file upload. Paste the contents of your bookmarks file into the text area instead."

---

## Testing Strategy

All test files live in `src/lib/` as `*.test.ts` (Vitest). Property-based tests use **fast-check** (`npm install --save-dev fast-check`). Run the full suite with `npm test` (Vitest in watch-off mode) and type-check with `npm run typecheck`.

### `src/lib/extract.test.ts`

**Unit / example tests:**
- Extracts inline Markdown links `[text](url)`.
- Extracts reference-style Markdown links.
- Extracts bare URLs in plain text.
- Extracts image links `![alt](url)`.
- Extracts `<a href>`, `<img src>`, `<link href>` from HTML.
- Ignores `javascript:`, `mailto:`, `tel:`, `data:`, `place:` schemes.
- Strips trailing punctuation from plain-text URLs.
- Parses bookmark HTML with Firefox `place:` entries.
- Returns `label` for bookmarks and Markdown link text.

**Property-based tests (fast-check, ≥ 100 iterations each):**
- Property 1 (Offset Validity): `fc.string()` for URL and surrounding text; assert `input.slice(offset, offset + url.length) === url` for every occurrence.
- Property 2 (Non-HTTP Scheme Exclusion): generate HTML with mixed schemes; assert only `http`/`https` URLs appear in output.
- Property 3 (Deduplication with Full Offset Retention): generate inputs with repeated URLs; assert unique-count and total-occurrence-count invariants.
- Property 4 (Trailing Punctuation Stripped): generate plain-text URL tokens with appended `.`, `,`, `)`, `]`; assert stripping.
- Property 12 (Line-Ending Independence): generate inputs; assert same URL set for `\r\n` vs `\n`.

### `src/lib/classify.test.ts`

**Unit / example tests:**
- Each branch of the decision table exercised with concrete HTTP status codes.
- Soft-fail flag correctly elevates 200 to Wounded.

**Property-based tests:**
- Property 8 (Status Classification Exhaustiveness): `fc.integer({min: 0, max: 999})` for httpStatus × `fc.boolean()` for softFail; assert return value is one of the four valid categories and function never throws.

### `src/lib/softfail.test.ts`

**Unit / example tests:**
- Body with `page not found` in `<title>` flagged.
- Body with `404` in `<h1>` flagged.
- Redirect from `https://example.com/article/deep/path` to `https://example.com/` flagged.
- Cross-domain redirect to shallower path flagged.
- No body with HEAD-only response: no body-based flag.

**Property-based tests:**
- Property 9 (Soft-404 Keyword Detection): `fc.oneof(...keywordArbitraries)` placed in `<title>` and `<h1>`; assert `isSoftFail: true` and non-empty reason.

### `src/lib/archive.test.ts`

**Unit / example tests (with mocked fetch):**
- Availability API hit first; CDX not called if Availability succeeds.
- CDX API called when Availability returns no snapshot.
- Returns `{ snapshotUrl: null, snapshotDate: null }` when both fail.
- Default timestamp is `currentDate - 1 year` as `YYYYMMDD`.

**Property-based tests:**
- Concurrency is never exceeded: mock fetch to track in-flight count; `fc.array(fc.webUrl(), {minLength: 1, maxLength: 20})`; assert max concurrency ≤ 4 during all runs.

### `src/lib/rewrite.test.ts`

**Unit / example tests:**
- Replace mode swaps dead URL with snapshot URL in plain text.
- Append mode inserts `(archived: ...)` after URL in plain text.
- Markdown Replace mode rewrites only the URL inside `()`.
- Markdown Append mode produces `[text](url) ([archived](snap))`.
- HTML Append mode inserts `<a href="snap">(archived)</a>` after `</a>`.
- URLs with no snapshot left unchanged; added to `unresolved`.

**Property-based tests:**
- Property 10 (Rewrite Preserves Non-URL Content): generate arbitrary text with URLs; assert non-URL character positions unchanged.
- Property 11 (Round-Trip Identity for All-Alive Inputs): generate inputs where all links are alive; assert output === input for both modes.

### `src/lib/report.test.ts`

**Unit / example tests:**
- Header row is first line.
- Filename produced from current date.
- Empty optional fields (snapshot_url, label) produce empty CSV columns.

**Property-based tests:**
- Property 13 (CSV RFC 4180 Round-Trip): `fc.array(fc.record({url: fc.webUrl(), reason: fc.string(), ...}))` including strings with commas, `"`, and newlines; parse generated CSV with a reference RFC 4180 parser; assert round-trip equality.

### `api/check.ts` (SSRF validation unit tests)

SSRF validation logic is extracted into a pure helper module `api/lib/validate.ts` so it can be tested without a live HTTP server.

**Unit / example tests:**
- Non-http/https scheme rejected.
- Port 8080 rejected; ports 80 and 443 accepted.
- URL > 2,048 characters rejected.
- Batch > 25 URLs rejected with 400.

**Property-based tests:**
- Property 6 (SSRF URL Rejection): generate URLs with arbitrary schemes and ports; assert all invalid ones are rejected.
- Property 7 (Private IP Range Blocking): `fc.ipV4()` and `fc.ipV6()` from fast-check; assert blocked ranges return `true` and public addresses return `false`. Cross-check with the CIDR math directly.
- Property 5 (Batch Size Invariant): `fc.array(fc.webUrl(), {minLength: 1, maxLength: 500})`; assert batch count and each batch size.
