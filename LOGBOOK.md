# Lazarus logbook

Where the project stands, newest entry first. Update at the end of every working session.

## Current status

- **What:** Lazarus, a web app that finds dead links in pasted text, link lists or bookmark exports and brings them back from the Internet Archive, shown as a graveyard.
- **Competition:** Kiroween 2026 (Kiro) on Devpost, **Resurrection** category. Prizes: 1st/2nd/3rd overall, $5k per category, bonuses for a blog post and a social post (#KiroweenHackathon26 at the start).
- **Deadline:** **Dec 4, 2026, 2:00 PM PT (Dec 5, 3:30 AM IST)**. No extensions. **Our target: submit by Dec 3 IST.**
- **Must:** built with Kiro (too little Kiro use = disqualified), new project, `/.kiro` (specs, hooks, steering) committed at the repo root, public repo with an open-source licence, working URL, public YouTube video under 3 minutes.
- **Live:** https://lazarus-bice.vercel.app (Vercel project udayasaran-kumar/lazarus; redeploy with `vercel deploy --prod`).
- **Git:** private GitHub repo https://github.com/Udayasaran-kumar/lazarus (make public before submitting).
- **Kiro:** kiro-cli 3.6.0, signed in with Google, free plan.
- **Stack:** Vite + React + TypeScript, one Vercel function for link checks (SSRF-safe), Wayback Availability and CDX APIs from the browser, Vitest.

## Next up

1. Owner: request Kiroween credits (closes Dec 1, 12 PM PT; ID check). Free plan resets Dec 1.
2. Make the repo public (owner's go-ahead), video showing a spec, a hook and steering on screen, Devpost text, blog post, social post (#KiroweenHackathon26 first).
3. Ideas from the Kiroween judges' mail (Nov 26): a little mischief in the UI (a guiding ghost, funny error messages) while staying clear.

## 2026-11-28 (deploy, spec complete)

- **Deployed** to Vercel. The function first crashed with ERR_MODULE_NOT_FOUND (Node ESM needs `.js` import extensions; local tsx runs hid it); fixed by hand and redeployed. Live checks: example.com alive, a real 404 dead, localhost, 127.0.0.1.nip.io, 169.254.169.254 and [::1] blocked, 26-URL batch rejected (400), GET 405, `/.env.local` 404. In the browser on the live site, GeoCities resurrected from the 1999 snapshot.
- **Kiro finished tasks 28-30:** samples, README with "How we used Kiro" (states that some integration fixes were made by hand with Claude Code), Apache-2.0 LICENSE, section spacing, https archive links. All 30 tasks done; 186 tests, typecheck and build pass. Redeployed.

## 2026-11-25 (build with Kiro)

- **Kiro spec** `lazarus-core` (17 requirements, design, 30 tasks) generated headlessly with `kiro-cli chat --v3 --mode spec`; Kiro implemented tasks 1-27 in three batches, tests first. 9.3 credits for the spec; about 32 of 50 free credits used after the API work (the agent review hook costs credits each time it fires).
- **Kiro bugfix spec** `ssrf-hardening` after Claude Code's review found: IP parsing failed open, multicast/reserved/NAT64 ranges unblocked, and a DNS-rebinding gap. Kiro added an undici Agent whose lookup validates the connected address, plus regression tests.
- **Kiro hooks:** `test-on-lib-save` (command) and `ssrf-review-on-api-save` (agent). The review hook fired during Kiro's own edits.
- **Found in live runs (not by the mocked tests):** (1) Node's global fetch rejected the undici 8 Agent, so every link read as dead; Kiro switched to undici's fetch and wrote it into tech.md. (2) The browser read the API reply as a bare array and hung at 0/6. (3) URL-based soft-404 checks never ran without a body, so GeoCities -> yahoo.com showed alive. (2), (3) and some typing were fixed by Claude Code by hand to save credits.
- **Verified** with a local server running the real `api/check.ts`: example.com alive, a real 404 dead, localhost and 127.0.0.1.nip.io blocked, unknown domain dead (DNS); in the browser GeoCities resurrected from a 9 Oct 1999 snapshot, rewritten Markdown correct. 185 tests, typecheck and build pass.

## 2026-11-25 (setup)

- **Read** the Kiroween rules (snapshot in `../rules-watch`). Chose Lazarus for the Resurrection category with the owner.
- **Checked:** Wayback Availability and CDX APIs allow browser (CORS) calls; checking arbitrary sites needs a server function.
- **Wrote** steering files `.kiro/steering/product.md`, `tech.md`, `structure.md` (by Claude Code, as inputs for Kiro). No app code yet: the app itself will be built with Kiro.
