# Lazarus

**Lazarus brings dead links back to life.**

Paste any Markdown, HTML, or plain text — or drop a browser bookmarks file — and Lazarus finds every `http(s)` link, checks whether it still resolves, and for each dead or wounded link searches the [Internet Archive Wayback Machine](https://web.archive.org/) for the closest surviving snapshot. The results are shown as a graveyard: dead links become tombstones, resurrected links rise as glowing spirits, and links that still work sit in a calm list at the bottom. When you're done, you can rewrite the original text with archive URLs in place, or download a CSV report of every link's status.

**Live URL:** https://lazarus-bice.vercel.app

Built for [Kiroween 2026](https://kiroween.devpost.com/), Resurrection category.

---

## Who it's for

- Students and researchers whose citations quietly rot
- Technical writers and open-source maintainers keeping docs and READMEs fresh
- Bloggers with years of linked posts
- Wikipedia editors chasing reference decay
- Anyone with an old bookmarks file they haven't opened since 2010

---

## Running locally

You need [Node.js](https://nodejs.org/) 20 or later and the [Vercel CLI](https://vercel.com/docs/cli).

```bash
# 1. Install dependencies
npm install

# 2. Start the development server (runs both the Vite front end and the Vercel function)
vercel dev

# The app is now at http://localhost:3000
# The API function is served at http://localhost:3000/api/check
```

Front end only (no link checking — API calls will fail):

```bash
npm run dev
```

### Other commands

```bash
npm test          # run the Vitest unit-test suite (186 tests)
npm run typecheck # TypeScript strict-mode check with no emit
npm run build     # production build to dist/
```

---

## Deploying to Vercel

```bash
vercel deploy
```

The only environment variable used automatically is `VERCEL_URL`, which Vercel injects at build time. No secrets or API keys are needed.

---

## SSRF protections

The Vercel serverless function (`api/check.ts`) fetches URLs that users supply, so it must not become an open proxy. These controls are in place and are tested in `api/lib/validate.test.ts` and `api/lib/ssrf-dispatcher.test.ts`:

- **Scheme and port:** only `http:` and `https:` are accepted; only ports 80, 443, or absent are allowed; URLs over 2 048 characters are rejected.
- **Private IP blocking:** the hostname is resolved with DNS before any connection is opened. Every returned address is checked against all blocked ranges: loopback (127.0.0.0/8), private (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16), link-local (169.254.0.0/16), CGNAT (100.64.0.0/10), reserved (0.0.0.0/8, 240.0.0.0/4), multicast (224.0.0.0/4, ff00::/8), IPv6 unspecified (::), ULA (fc00::/7), IPv6 link-local (fe80::/10), IPv4-mapped IPv6 (::ffff:0:0/96), and NAT64 addresses that embed a private IPv4 (64:ff9b::/96). Fail-open parsing bugs are fixed: an unparseable address is treated as blocked, not allowed.
- **DNS rebinding (TOCTOU) mitigation:** the function uses an undici `Agent` whose `connect.lookup` hook intercepts the connection-level DNS resolution. The hook validates every resolved address with the same private-IP check and passes only the validated address to the TCP layer, so a hostile DNS server cannot serve a private IP on the second resolution after passing the pre-check.
- **Redirect validation:** each hop in a redirect chain (up to 5) is re-validated through all the same layers before the next request is sent.
- **Response body isolation:** the function never forwards response headers or bodies to the client. It returns only `{ url, status, httpStatus, finalUrl, reason }`.
- **Batch limit:** requests containing more than 25 URLs are rejected with HTTP 400 before any network activity.

---

## How we used Kiro

Lazarus was built almost entirely in [Kiro](https://kiro.dev), using kiro-cli 3.6.0 in headless mode.

### Steering files

Three workspace-level steering files in `.kiro/steering/` shaped every agent run from the start:

- **`product.md`** — describes what Lazarus does, the graveyard metaphor, the target audience, and what the app must never do (invent URLs, store user text, require a login).
- **`tech.md`** — specifies the full stack (Vite + React + TypeScript strict, one Vercel function, Wayback APIs from the browser), the security rules for `api/check.ts` (SSRF, TOCTOU, batch limit, response isolation), and an implementation note pinning `fetch` and `Agent` to the same undici import.
- **`structure.md`** — maps every module to its file path and states the rule that every `src/lib/` module gets a sibling test file.

These files were written before any Kiro run (drafted with Claude Code from the product idea, as the brief for Kiro). Every agent and spec run that followed could see them, so the generated code matched the intended architecture from the first task. Kiro later added an implementation note to `tech.md` itself after a live bug (see below).

### lazarus-core spec

The main spec (`lazarus-core`, 17 requirements, 30 tasks) was generated with `kiro-cli chat --v3 --mode spec`, then executed in three headless agent batches:

- **Tasks 1–8** — project scaffold, shared types, link extraction, status classification and soft-404 detection, tests before implementation.
- **Tasks 9–19** — Wayback lookups, rewriting, CSV, the SSRF validation helper (`api/lib/validate.ts`) and the Vercel function (`api/check.ts`), tests first.
- **Tasks 20–27** — React components (InputPanel, Tombstone, Spirit, Graveyard, ErrorBoundary), app wiring, CSS theme, and accessibility audit.
- **Tasks 28–30** — sample inputs, this README, licence, final checkpoint and small UI polish.

Kiro followed the spec tasks in order, ran `npm test` and `npm run typecheck` at each checkpoint, and updated `tasks.md` as it went. The whole project fit in Kiro's free plan (50 credits a month).

### ssrf-hardening bugfix spec

After the initial build a code review (triggered by Claude Code) found three SSRF defects: IP parsing failed open on malformed input, several blocked ranges were missing (multicast, reserved, NAT64), and a DNS-rebinding TOCTOU gap existed between the pre-check and the actual TCP connection. These are documented in `.kiro/specs/ssrf-hardening/bugfix.md`.

A second Kiro spec (`ssrf-hardening`) captured the expected correct behaviour as regression tests (task 1) and then fixed each defect (tasks 2–4). Kiro added the undici `Agent` TOCTOU mitigation, the missing IP ranges, and the fail-closed parsing guards in a single agent run.

### Hooks

Two hooks in `.kiro/hooks/` ran automatically throughout development:

- **`test-on-lib-save`** (command hook) — runs `npm test -- --run` whenever a file under `src/lib/` or `api/` is saved. This meant a failing test was surfaced immediately after every agent edit rather than at the end of a batch.
- **`ssrf-review-on-api-save`** (agent hook) — when `api/check.ts` or any `api/lib/*.ts` file is saved, an agent reviews the diff against the SSRF rules in `tech.md` and reports any violation. This hook fired during Kiro's own edits to the API function and confirmed each change met the security rules. It also costs credits each time it runs (factored into the ~32 credits used).

### Hand fixes

Some bugs only showed up in live runs, which the mocked unit tests could not catch. Claude Code found them by running the real function and the app in a browser:

1. Node's global `fetch` rejected the undici `Agent` dispatcher (two different undici copies), so every link was reported dead. Claude Code wrote the bug report; **Kiro** fixed it (undici's own `fetch`), added a regression test and recorded the rule in `tech.md`. The follow-up TypeScript typing fix was made by hand.
2. Fixed by hand: the browser read the API reply as a bare array instead of `{ results: [...] }`, leaving the UI stuck at 0 of N links checked.
3. Fixed by hand: the URL-based soft-404 checks (redirect to a home page, cross-domain redirect to a shallower path) only ran when a page body was present, and the API never sends bodies, so a dead GeoCities page that now redirects to yahoo.com showed as alive.
4. Fixed by hand: on Vercel the function crashed with `ERR_MODULE_NOT_FOUND`, because Node ESM needs `.js` extensions on relative imports.

Hand fixes were made with Claude Code to save Kiro credits; every one is described in the git history.

The steering files, specs, tasks, and hooks are all committed in `.kiro/` for judges to inspect.

---

## Attribution

Snapshot lookup uses two public, CORS-enabled APIs from the [Internet Archive](https://archive.org/):

- **Wayback Availability API** — `https://archive.org/wayback/available?url=<url>&timestamp=<YYYYMMDD>`
- **CDX API** — `https://web.archive.org/cdx/search/cdx?url=<url>&output=json&filter=statuscode:200&limit=-5`

No API key is required. The Internet Archive is a 501(c)(3) non-profit; consider [donating](https://archive.org/donate).

---

## Licence

Apache 2.0. See [LICENSE](LICENSE).
