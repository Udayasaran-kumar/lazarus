---
inclusion: always
---

# Tech

- **Front end:** Vite + React + TypeScript (strict). Plain CSS with custom properties; no UI framework. No analytics, no trackers.
- **Server:** one Vercel serverless function, `api/check.ts` (Node runtime), that checks a batch of up to 25 URLs and returns their status. It exists only because browsers cannot read the status of other sites (CORS).
- **Internet Archive:** called from the browser. Use the Wayback Availability API `https://archive.org/wayback/available?url=<url>&timestamp=<YYYYMMDD>` (CORS allowed) and, when that finds nothing, the CDX API `https://web.archive.org/cdx/search/cdx?url=<url>&output=json&filter=statuscode:200&limit=-5`. Be polite: at most 4 requests in parallel, back off on HTTP 429 using `Retry-After`.
- **Hosting:** Vercel (the owner's account). No secrets or API keys anywhere.
- **Tests:** Vitest. Pure logic (link extraction, status classification, soft-404 detection, rewriting text, CSV) lives in `src/lib/` and is unit tested. Run `npm test` and `npm run typecheck` before calling a task done.

## Security rules for `api/check.ts` (non-negotiable)

The function fetches URLs that users supply, so it must not become an open proxy or reach private networks (SSRF):

- Only `http:` and `https:` URLs, ports 80 and 443 only, at most 2,048 characters.
- Resolve the hostname with DNS first and refuse loopback, private, link-local, carrier-grade NAT, multicast and reserved IPv4/IPv6 ranges (127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16, 100.64.0.0/10, 0.0.0.0/8, ::1, fc00::/7, fe80::/10, and IPv4-mapped forms). Re-check every redirect hop the same way; follow at most 5 redirects manually.
- Use `HEAD`, falling back to `GET` when HEAD is refused (405/403/501). Read at most 64 KB of the body (only for soft-404 detection), 8-second timeout per URL.
- Never return response bodies or headers to the client, only `{ url, status, httpStatus, finalUrl, reason }`.
- Batch limit 25 URLs per request; reject bigger batches with 400.
- Send a clear User-Agent: `LazarusLinkChecker/1.0 (+https://<deployed-host>)`.

## Style

- Small, pure functions; no classes unless needed. Name things for what they do.
- Errors are shown to the user in plain words; never a blank screen.

## Implementation note — undici fetch/Agent coupling

`api/check.ts` must import `fetch` from `'undici'` (not use the Node global `fetch`).
Node bundles its own copy of undici internally; passing an undici `Agent` as `dispatcher`
to the global `fetch` causes `UND_ERR_INVALID_ARG: invalid onRequestStart method` and
makes every request fail silently as `connection_refused`.  Keeping `fetch` and `Agent`
from the same `undici` import is non-negotiable.
