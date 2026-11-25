# Requirements Document

## Introduction

Lazarus is a browser-based tool that helps users find, check, and revive dead links in their writing. A user pastes Markdown, HTML, plain text, or drops a `bookmarks.html` browser export; Lazarus extracts every `http(s)` link, checks each one for liveness, searches the Internet Archive (Wayback Machine) for snapshots of dead or wounded links, and returns the original text with dead links replaced or annotated — plus a downloadable CSV report. All parsing and rewriting runs in the browser; a single Vercel serverless function (`api/check.ts`) handles cross-origin HTTP status checks.

## Glossary

- **Lazarus**: The browser-based application described in this document.
- **LinkExtractor**: The browser-side module (`src/lib/extract.ts`) that finds HTTP(S) links in input text.
- **CheckFunction**: The Vercel serverless function (`api/check.ts`) that fetches URL status codes on behalf of the browser.
- **StatusClassifier**: The browser-side module (`src/lib/classify.ts`) that maps raw HTTP results to one of the four link statuses.
- **SoftFailDetector**: The browser-side module (`src/lib/softfail.ts`) that identifies soft-404 and redirect-to-homepage responses.
- **ArchiveLookup**: The browser-side module (`src/lib/archive.ts`) that queries the Wayback Machine for snapshots.
- **Rewriter**: The browser-side module (`src/lib/rewrite.ts`) that substitutes or annotates links in the original text.
- **ReportGenerator**: The browser-side module (`src/lib/report.ts`) that produces a CSV export.
- **GraveyardUI**: The React component tree (`src/components/Graveyard`, `Tombstone`, `Spirit`, etc.) that presents link results.
- **InputPanel**: The React component (`src/components/InputPanel`) that accepts user input.
- **Alive**: A link status meaning the URL returned HTTP 2xx (and passed soft-404 checks).
- **Dead**: A link status meaning the URL returned HTTP 404, 410, DNS failure, or connection refused.
- **Wounded**: A link status meaning the URL returned a timeout, HTTP 5xx, was redirected to a homepage, or showed a soft-404 page.
- **Unknown**: A link status meaning the check could not be completed for any other reason.
- **Snapshot**: An Internet Archive (Wayback Machine) copy of a URL at a specific date.
- **Tombstone**: A GraveyardUI card representing a Dead or Wounded link.
- **Spirit**: A GraveyardUI card representing a link that has been resurrected via a Snapshot.
- **Replace mode**: A rewrite strategy in which the dead URL in the text is swapped for the archive URL.
- **Append mode**: A rewrite strategy in which the original URL is kept and an "(archived)" link is inserted next to it.
- **Batch**: A group of up to 25 URLs sent together to the CheckFunction in one HTTP request.
- **SSRF**: Server-Side Request Forgery — a class of attack where the server is tricked into fetching internal network resources.

---

## Requirements

### Requirement 1: Input Acceptance

**User Story:** As a user, I want to paste or drop my content into Lazarus and have every link found automatically, so that I do not have to copy URLs by hand.

#### Acceptance Criteria

1. THE InputPanel SHALL accept pasted or typed text containing Markdown, HTML, or plain text via a textarea.
2. THE InputPanel SHALL accept a `bookmarks.html` browser export file dropped onto the drop zone or selected via a file-input control.
3. WHEN a `bookmarks.html` file is provided, THE InputPanel SHALL read the file contents in the browser without uploading it to any server.
4. WHEN the user submits input, THE InputPanel SHALL pass the raw text to the LinkExtractor before any other processing begins.
5. IF the submitted input contains no recognisable `http` or `https` links, THEN THE InputPanel SHALL display a plain-language message stating that no links were found.
6. THE InputPanel SHALL accept input up to 1,000,000 characters without truncation or error.

---

### Requirement 2: Link Extraction from Markdown

**User Story:** As a technical writer or open-source maintainer, I want links extracted from Markdown source, so that inline links, reference links, and bare URLs are all checked.

#### Acceptance Criteria

1. WHEN Markdown input is provided, THE LinkExtractor SHALL extract URLs from inline links of the form `[text](url)`.
2. WHEN Markdown input is provided, THE LinkExtractor SHALL extract URLs from reference-style links of the form `[text][id]` where the reference definition `[id]: url` appears elsewhere in the document.
3. WHEN Markdown input is provided, THE LinkExtractor SHALL extract bare `http://` and `https://` URLs that appear outside of link syntax.
4. WHEN Markdown input is provided, THE LinkExtractor SHALL extract URLs from image links of the form `![alt](url)`.
5. THE LinkExtractor SHALL preserve the character offset of each extracted URL within the original input so the Rewriter can substitute links in place.
6. THE LinkExtractor SHALL deduplicate extracted URLs such that each unique URL is checked at most once, while retaining all offsets for every occurrence.

---

### Requirement 3: Link Extraction from HTML

**User Story:** As a blogger or Wikipedia editor, I want links extracted from raw HTML, so that anchor `href` attributes and image `src` attributes are all checked.

#### Acceptance Criteria

1. WHEN HTML input is provided, THE LinkExtractor SHALL extract URLs from `<a href="url">` attributes.
2. WHEN HTML input is provided, THE LinkExtractor SHALL extract URLs from `<img src="url">` attributes.
3. WHEN HTML input is provided, THE LinkExtractor SHALL extract URLs from `<link href="url">` attributes.
4. THE LinkExtractor SHALL ignore `javascript:`, `mailto:`, `tel:`, and `data:` scheme values and SHALL NOT include them in the extracted URL list.
5. THE LinkExtractor SHALL preserve the character offset of each extracted URL in the original HTML string so the Rewriter can substitute links in place.

---

### Requirement 4: Link Extraction from Plain Text

**User Story:** As a user with a plain list of URLs, I want Lazarus to recognise every URL in my text, so that I can check a list without manually formatting it.

#### Acceptance Criteria

1. WHEN plain-text input is provided, THE LinkExtractor SHALL extract every token that begins with `http://` or `https://` and continues until the first whitespace or end of string.
2. THE LinkExtractor SHALL strip a trailing punctuation character (`.`, `,`, `)`, `]`) from a plain-text URL when that character is not part of a valid URL path.
3. THE LinkExtractor SHALL preserve the character offset of each extracted URL within the original plain-text string.

---

### Requirement 5: Link Extraction from Browser Bookmarks

**User Story:** As a user with an old bookmarks collection, I want Lazarus to extract every bookmarked URL from a `bookmarks.html` export, so that I can audit my entire collection at once.

#### Acceptance Criteria

1. WHEN a `bookmarks.html` file is provided, THE LinkExtractor SHALL parse the file as HTML and extract every URL from `<a href="url">` elements.
2. THE LinkExtractor SHALL ignore `place:` scheme URLs that Firefox bookmark exports include for folder items.
3. WHEN a `bookmarks.html` file is provided, THE LinkExtractor SHALL also extract the link's text label and include it in the result alongside the URL for display in the GraveyardUI and CSV report.

---

### Requirement 6: Link Status Checking via CheckFunction

**User Story:** As a user, I want every extracted link to be checked for liveness, so that I know which ones still work and which ones are broken.

#### Acceptance Criteria

1. WHEN links have been extracted, THE LinkExtractor result SHALL be passed to the CheckFunction in Batches of at most 25 URLs per request.
2. THE CheckFunction SHALL attempt an HTTP `HEAD` request for each URL in the Batch, with an 8-second timeout per URL.
3. WHEN the target server responds to `HEAD` with HTTP 405, 403, or 501, THE CheckFunction SHALL retry the URL using an HTTP `GET` request with the same 8-second timeout.
4. WHEN performing a `GET` fallback, THE CheckFunction SHALL read at most 64 KB of the response body.
5. THE CheckFunction SHALL send the `User-Agent` header value `LazarusLinkChecker/1.0 (+https://<deployed-host>)` on every outbound request.
6. THE CheckFunction SHALL follow redirects manually up to a maximum of 5 hops; on the 6th redirect THE CheckFunction SHALL treat the URL as Wounded.
7. WHEN a URL check completes, THE CheckFunction SHALL return only the fields `{ url, status, httpStatus, finalUrl, reason }` to the browser; response bodies and response headers from the target server SHALL NOT be forwarded.
8. WHEN a Batch contains more than 25 URLs, THE CheckFunction SHALL reject the request with HTTP 400.
9. WHILE multiple Batches are in flight, THE Lazarus browser client SHALL send at most 4 Batch requests to the CheckFunction in parallel.
10. THE CheckFunction SHALL complete the response for each Batch within 10 seconds; individual URLs that exceed the 8-second timeout SHALL be reported with status Unknown.

---

### Requirement 7: SSRF Protection in CheckFunction

**User Story:** As the application operator, I want the CheckFunction to be safe against server-side request forgery, so that users cannot use Lazarus to probe or attack internal networks.

#### Acceptance Criteria

1. THE CheckFunction SHALL only process URLs with `http:` or `https:` schemes; URLs with any other scheme SHALL be rejected with HTTP 400.
2. THE CheckFunction SHALL only process URLs with host port 80, 443, or no explicit port; URLs specifying any other port SHALL be rejected with HTTP 400.
3. THE CheckFunction SHALL reject URLs longer than 2,048 characters with HTTP 400.
4. WHEN a URL hostname is resolved to an IP address, THE CheckFunction SHALL refuse the request if that IP address falls within any of the following ranges: `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `100.64.0.0/10`, `0.0.0.0/8`, `::1`, `fc00::/7`, `fe80::/10`, or IPv4-mapped IPv6 forms of these ranges.
5. WHEN the CheckFunction follows a redirect, THE CheckFunction SHALL re-validate the redirect target URL and its resolved IP address against all rules in this requirement before making the next request.

---

### Requirement 8: Link Status Classification

**User Story:** As a user, I want each link labelled clearly as alive, dead, wounded, or unknown, so that I can immediately see which links need attention.

#### Acceptance Criteria

1. WHEN the CheckFunction returns HTTP 2xx for a URL (and the SoftFailDetector does not flag it), THE StatusClassifier SHALL assign status Alive.
2. WHEN the CheckFunction returns HTTP 404 or 410 for a URL, THE StatusClassifier SHALL assign status Dead.
3. WHEN the CheckFunction reports a DNS resolution failure or connection refused for a URL, THE StatusClassifier SHALL assign status Dead.
4. WHEN the CheckFunction returns HTTP 5xx for a URL, THE StatusClassifier SHALL assign status Wounded.
5. WHEN the CheckFunction reports a timeout for a URL, THE StatusClassifier SHALL assign status Wounded.
6. WHEN the SoftFailDetector flags a URL as a soft-404 or redirect-to-homepage, THE StatusClassifier SHALL assign status Wounded.
7. WHEN the CheckFunction returns any HTTP status not covered by the above criteria, THE StatusClassifier SHALL assign status Unknown.
8. WHEN a redirect chain ends at a URL with a different domain than the original URL and the final page title or URL pattern matches a known homepage pattern, THE StatusClassifier SHALL assign status Wounded.

---

### Requirement 9: Soft-404 and Redirect-to-Homepage Detection

**User Story:** As a user, I want Lazarus to detect pages that return HTTP 200 but are actually error or homepage substitutions, so that "alive" links are genuinely alive.

#### Acceptance Criteria

1. WHEN a URL returns HTTP 200, THE SoftFailDetector SHALL examine the response body (up to 64 KB) for signals that the page is a soft-404, including keywords such as "page not found", "404", "doesn't exist", and "no longer available" appearing in the `<title>` or prominent heading elements.
2. WHEN a URL's redirect chain ends at a domain root path (e.g. `https://example.com/`) or a path whose final segment is `index.html` or `home`, and the original URL pointed to a deeper path, THE SoftFailDetector SHALL flag the result as a redirect-to-homepage.
3. WHEN a URL returns HTTP 200 and the response `Content-Type` indicates HTML, THE SoftFailDetector SHALL compare the final URL's domain and path depth against the original URL to detect cross-domain homepage redirects.
4. WHEN the SoftFailDetector flags a URL, THE SoftFailDetector SHALL provide a human-readable `reason` string (e.g. `"Soft 404: title contains 'Page not found'"`) that the GraveyardUI displays on the Tombstone.
5. IF the response body is not available (e.g. the check used only HEAD and no body was returned), THEN THE SoftFailDetector SHALL rely solely on URL-pattern and redirect-chain analysis and SHALL NOT mark a URL as a soft-404 based on body content.

---

### Requirement 10: Internet Archive Wayback Lookup

**User Story:** As a user, I want Lazarus to automatically find an archived version of each dead or wounded link, so that I can link readers to the page as it was.

#### Acceptance Criteria

1. WHEN a link is classified as Dead or Wounded, THE ArchiveLookup SHALL query the Wayback Availability API at `https://archive.org/wayback/available?url=<url>&timestamp=<YYYYMMDD>`.
2. WHEN the Wayback Availability API returns a Snapshot URL, THE ArchiveLookup SHALL record that Snapshot URL and its timestamp for use by the GraveyardUI and Rewriter.
3. WHEN the Wayback Availability API returns no result for a URL, THE ArchiveLookup SHALL fall back to the CDX API at `https://web.archive.org/cdx/search/cdx?url=<url>&output=json&filter=statuscode:200&limit=-5` and select the most recent result.
4. WHEN neither the Wayback Availability API nor the CDX API finds a Snapshot for a URL, THE ArchiveLookup SHALL record the URL as having no archive available and SHALL NOT synthesise a Snapshot URL.
5. THE ArchiveLookup SHALL send at most 4 Wayback API requests in parallel across all in-progress lookups.
6. WHEN the Wayback API responds with HTTP 429, THE ArchiveLookup SHALL pause all requests to that API, read the `Retry-After` response header value in seconds, wait that duration, then resume requests.
7. WHEN the `Retry-After` header is absent after a 429 response, THE ArchiveLookup SHALL wait 10 seconds before resuming.
8. THE ArchiveLookup SHALL use the timestamp corresponding to when the link was likely written; in the absence of explicit metadata, THE ArchiveLookup SHALL default to the current date minus one year expressed as `YYYYMMDD`.

---

### Requirement 11: Graveyard UI — Results Display

**User Story:** As a user, I want to see my link-check results as a themed graveyard so that the status of each link is immediately visible and memorable.

#### Acceptance Criteria

1. WHEN results are available, THE GraveyardUI SHALL group links into three sections: Dead/Wounded links displayed as Tombstones, resurrected links displayed as Spirits, and Alive links displayed as a calm list.
2. WHEN a Tombstone is rendered, THE GraveyardUI SHALL display the original URL, the HTTP status code or failure reason, and the `reason` string from the SoftFailDetector if present.
3. WHEN a Spirit is rendered, THE GraveyardUI SHALL display the original URL, the Snapshot URL as a clickable link, and the Snapshot date in a human-readable format (e.g. `12 March 2019`).
4. WHEN results are available, THE GraveyardUI SHALL display a summary count of Alive, Dead, Wounded, and Unknown links at the top of the results section.
5. THE GraveyardUI SHALL apply the dark, high-contrast visual theme described in the product definition; it SHALL NOT use colour alone to convey status (each status SHALL also have a distinct text label and icon or shape).
6. WHILE the link-check and archive-lookup operations are in progress, THE GraveyardUI SHALL display a progress indicator showing the number of links checked out of the total.

---

### Requirement 12: Graveyard UI — Accessibility

**User Story:** As a user who relies on a keyboard or screen reader, I want the GraveyardUI to be fully navigable and readable without a mouse, so that Lazarus is usable regardless of ability.

#### Acceptance Criteria

1. THE GraveyardUI SHALL be fully navigable using only a keyboard; every interactive element (Tombstone expand, Spirit snapshot link, rewrite buttons, download button) SHALL be reachable via Tab and activatable via Enter or Space.
2. THE GraveyardUI SHALL provide `aria-label` or `aria-describedby` attributes on every Tombstone and Spirit card describing the URL and its status in plain English.
3. THE GraveyardUI SHALL announce dynamic result updates (new tombstones appearing during batch checking) using an ARIA live region with `aria-live="polite"`.
4. WHERE the user has set `prefers-reduced-motion: reduce` in their operating system, THE GraveyardUI SHALL disable or replace all CSS animations and transitions with instant state changes.
5. THE GraveyardUI SHALL maintain a colour-contrast ratio of at least 4.5:1 between text and its background for all status labels, URLs, and body copy, in accordance with WCAG 2.1 AA.

---

### Requirement 13: Text Rewriting — Replace Mode

**User Story:** As a writer, I want Lazarus to replace dead links in my text with their archive equivalents in one click, so that I can get a clean, updated document immediately.

#### Acceptance Criteria

1. WHEN the user selects Replace mode and clicks the rewrite action, THE Rewriter SHALL replace each dead or wounded URL in the original input text with the corresponding Snapshot URL.
2. WHEN a dead or wounded URL has no Snapshot available, THE Rewriter SHALL leave the original URL unchanged in the output text and SHALL mark it visually as unresolvable in the GraveyardUI.
3. THE Rewriter SHALL preserve all text, formatting, and markup that is not part of a replaced URL; no characters outside the replaced URL spans SHALL be modified.
4. WHEN the rewrite completes, THE GraveyardUI SHALL display the full rewritten text in a read-only output area with a "Copy to clipboard" button.
5. WHEN the user clicks "Copy to clipboard", THE GraveyardUI SHALL copy the rewritten text to the system clipboard and confirm the action with a brief visible and screen-reader-announced notification.

---

### Requirement 14: Text Rewriting — Append Mode

**User Story:** As a writer, I want Lazarus to annotate dead links with an archive link beside the original, so that readers can see both the original broken URL and the archive version.

#### Acceptance Criteria

1. WHEN the user selects Append mode and clicks the rewrite action, THE Rewriter SHALL insert an `(archived: <snapshot_url>)` annotation immediately after each dead or wounded URL in the original text.
2. WHEN a dead or wounded URL has no Snapshot available, THE Rewriter SHALL leave the original URL unchanged in the output text and SHALL NOT insert any annotation for that URL.
3. WHEN the input format is Markdown and a dead link uses the syntax `[text](url)`, THE Rewriter SHALL produce `[text](url) ([archived](snapshot_url))` in Append mode.
4. WHEN the input format is HTML and a dead link uses `<a href="url">`, THE Rewriter SHALL produce `<a href="url">text</a> <a href="snapshot_url">(archived)</a>` in Append mode.
5. THE Rewriter SHALL preserve all text, formatting, and markup outside the annotated URL spans in Append mode.

---

### Requirement 15: CSV Report

**User Story:** As a researcher or technical writer, I want a downloadable CSV file of all checked links, so that I can review results offline, share them with colleagues, or import them into a spreadsheet.

#### Acceptance Criteria

1. WHEN the user clicks the download action, THE ReportGenerator SHALL produce a UTF-8 encoded CSV file with the following columns in order: `url`, `status`, `http_status`, `final_url`, `reason`, `snapshot_url`, `snapshot_date`, `label`.
2. THE ReportGenerator SHALL include one row per unique extracted URL.
3. THE ReportGenerator SHALL populate the `label` column with the link text or bookmark title where available, and leave it empty otherwise.
4. THE ReportGenerator SHALL populate `snapshot_url` and `snapshot_date` for URLs where a Snapshot was found, and leave both columns empty for URLs with no Snapshot.
5. THE ReportGenerator SHALL quote any CSV field value that contains a comma, double-quote, or newline character using standard RFC 4180 quoting rules.
6. WHEN the browser triggers the download, THE ReportGenerator SHALL name the file `lazarus-report-<YYYY-MM-DD>.csv` using the current local date.
7. THE ReportGenerator SHALL include a header row as the first line of the CSV file.

---

### Requirement 16: Parser Round-Trip Integrity

**User Story:** As a developer, I want the link extraction and rewriting modules to be invertible, so that text that passes through Lazarus and has no dead links is returned unchanged.

#### Acceptance Criteria

1. FOR ALL input texts in which every extracted link is classified as Alive, THE Rewriter SHALL produce an output string identical to the input string in both Replace mode and Append mode.
2. THE LinkExtractor SHALL extract the same set of URLs regardless of whether the input text contains Windows-style (`\r\n`) or Unix-style (`\n`) line endings.
3. FOR ALL valid input texts, applying THE LinkExtractor followed by THE Rewriter with no substitutions SHALL yield a string byte-for-byte identical to the original input.

---

### Requirement 17: Error Handling and User Feedback

**User Story:** As a user, I want Lazarus to tell me in plain words when something goes wrong, so that I am never left staring at a blank screen or a cryptic error code.

#### Acceptance Criteria

1. WHEN the CheckFunction returns a non-200 HTTP status for a Batch request (e.g. 429, 500), THE Lazarus browser client SHALL display a plain-language error message explaining what happened and offering a retry option.
2. WHEN a network error prevents any Batch request from reaching the CheckFunction, THE Lazarus browser client SHALL display a plain-language message and SHALL NOT remove already-displayed partial results.
3. WHEN the ArchiveLookup encounters a network error, THE ArchiveLookup SHALL mark affected URLs as having no Snapshot and SHALL log the error to the browser console; THE GraveyardUI SHALL show those URLs without archive information rather than displaying an error screen.
4. IF the user's browser does not support the File API (required for bookmarks.html upload), THEN THE InputPanel SHALL display a message explaining that file upload is unsupported in this browser and SHALL offer the textarea input as an alternative.
5. WHEN any unhandled JavaScript exception occurs during extraction, checking, or rewriting, THE Lazarus browser client SHALL catch the exception, display a plain-language message to the user, and preserve any results already computed.
