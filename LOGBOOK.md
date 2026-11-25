# Lazarus logbook

Where the project stands, newest entry first. Update at the end of every working session.

## Current status

- **What:** Lazarus, a web app that finds dead links in pasted text, link lists or bookmark exports and brings them back from the Internet Archive, shown as a graveyard.
- **Competition:** Kiroween 2026 (Kiro) on Devpost, **Resurrection** category. Prizes: 1st/2nd/3rd overall, $5k per category, bonuses for a blog post and a social post (#KiroweenHackathon26 at the start).
- **Deadline:** **Dec 4, 2026, 2:00 PM PT (Dec 5, 3:30 AM IST)**. No extensions. **Our target: submit by Dec 3 IST.**
- **Must:** built with Kiro (too little Kiro use = disqualified), new project, `/.kiro` (specs, hooks, steering) committed at the repo root, public repo with an open-source licence, working URL, public YouTube video under 3 minutes.
- **Stack (planned):** Vite + React + TypeScript, one Vercel function for link checks (SSRF-safe), Wayback Availability and CDX APIs from the browser, Vitest.

## Next up

1. Owner: install Kiro CLI, `kiro-cli login`, request Kiroween credits (closes Dec 1, 12 PM PT; ID check).
2. Generate the spec with Kiro (requirements, design, tasks) from the steering files, then implement the tasks with Kiro.
3. Kiro hooks: run tests on save; review the SSRF rules when `api/` changes.
4. Deploy to Vercel, public GitHub repo (Apache-2.0), video, Devpost text, blog post, social post.

## 2026-11-25

- **Read** the Kiroween rules (snapshot in `../rules-watch`). Chose Lazarus for the Resurrection category with the owner.
- **Checked:** Wayback Availability and CDX APIs allow browser (CORS) calls; checking arbitrary sites needs a server function.
- **Wrote** steering files `.kiro/steering/product.md`, `tech.md`, `structure.md` (by Claude Code, as inputs for Kiro). No app code yet: the app itself will be built with Kiro.
