---
inclusion: always
---

# Structure

```
api/check.ts            Vercel function: batch link status check (SSRF-safe)
src/lib/extract.ts      find links in Markdown, HTML, plain text and bookmarks.html
src/lib/classify.ts     turn HTTP results into alive / dead / wounded / unknown
src/lib/softfail.ts     soft-404 and "redirected to home page" detection
src/lib/archive.ts      Wayback Availability + CDX lookups, rate limited
src/lib/rewrite.ts      put archive links back into the original text
src/lib/report.ts       CSV report
src/lib/*.test.ts       Vitest unit tests next to the code they test
src/components/         React components (Graveyard, Tombstone, Spirit, InputPanel, ...)
src/App.tsx, main.tsx   app shell
public/                 static assets (icons; all made for this project)
samples/                example inputs for judges (a README with dead links, a bookmarks file)
```

- Keep the server thin: all parsing and rewriting happens in the browser.
- Every new module in `src/lib/` gets a test file.
- `README.md` explains what Lazarus does, how to run it, and how Kiro was used (specs, steering, hooks).
