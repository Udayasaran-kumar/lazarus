# Devpost submission: Lazarus (Kiroween 2026)

Copy each block into the matching Devpost field. Lines marked **YOU** need your action.

Deadline: **Dec 4, 2026, 2:00 PM PT (Dec 5, 3:30 AM IST)**. No extensions, no late entries. Our target: **submit by Dec 3 IST**.

Form: https://kiroween.devpost.com/ → "Enter a submission".

---

## 1. Project overview

**Project name**

```
Lazarus
```

**Elevator pitch** (200 max)

```
Paste anything with links. Lazarus finds the dead ones and raises them from the Internet Archive, then hands your text back with every corpse replaced by a living snapshot.
```

**Category**

```
Resurrection
```

**Bonus categories** (only those you actually do): Bonus Blog Prize (if the blog post is published), Social Blitz (if the social post is up). **YOU:** Ghost of Kiroween Past only if you registered for Kiroween 2025.

---

## 2. About the project (Markdown)

```markdown
## Inspiration
Links die. Pew Research Center found that 38% of web pages that existed in 2013 could no longer be reached ten years later. Every student's bibliography, every README and every old blog post slowly fills with 404s, and fixing them means checking each link by hand and digging through the Wayback Machine. The Resurrection category asked us to bring dead technology back to life; Lazarus brings back the dead web, one link at a time.

## What it does
1. **Summon:** paste Markdown, HTML or plain text, or drop a browser bookmarks export. Lazarus finds every http(s) link.
2. **Examine:** a small server function checks each link: **alive**, **dead** (404/410, DNS failure, refused), **wounded** (timeouts, server errors, or a "soft 404" that quietly redirects to a home page) or **unknown**.
3. **Resurrect:** for every dead or wounded link Lazarus asks the Internet Archive for the closest real snapshot and shows its date.
4. **Return:** you get your text back with dead links swapped for their archive copies (or kept, with an "(archived)" link added), plus a CSV report.

The results are a **graveyard**: dead links are tombstones, resurrected links rise as glowing spirits, the living sit calmly at the bottom. It is spooky but readable: high contrast, keyboard navigable, screen-reader labels, and it respects reduced-motion settings.

Lazarus never invents a replacement link. It only offers snapshots that really exist. No login, no API key, and your text never leaves the browser except the list of links being checked.

## How we built it (with Kiro)
- **Steering first.** Three steering files (`product.md`, `tech.md`, `structure.md`) set the product rules, the stack and non-negotiable security rules before any code existed.
- **Spec-driven build.** `kiro-cli chat --v3 --mode spec` turned the steering into the `lazarus-core` spec: 17 requirements in EARS form, a design with 13 correctness properties, and 30 tasks. Kiro then built all 30 tasks in headless agent runs, tests first, checking `npm test` and `npm run typecheck` at each checkpoint.
- **A bugfix spec for security.** The link checker fetches addresses users type, so it must not become a door into private networks (SSRF). A review found three gaps: IP parsing failed open, multicast/reserved/NAT64 ranges were missing, and DNS rebinding could swap in a private address between the check and the connection. Kiro's bugfix workflow (`ssrf-hardening`) wrote regression tests first, then fixed all three with an undici Agent that validates the exact address it connects to.
- **Hooks that guard the code.** `test-on-lib-save` runs the tests whenever logic files change. `ssrf-review-on-api-save` is an agent hook that reviews every change to the server function against the security rules, and it fired during Kiro's own edits.
- **Stack:** React + TypeScript + Vite, one Vercel function, the Internet Archive's Availability and CDX APIs called from the browser, Vitest (186 tests).

## Challenges we ran into
- **Mocks lie.** Every unit test passed while the real function reported example.com as dead: Node's built-in fetch rejected the undici Agent. Only a live run showed it. Kiro fixed it and wrote the rule into its own steering file so it can't come back.
- **Soft 404s.** Many dead pages don't return 404; they redirect to a home page (GeoCities now lands on yahoo.com). Lazarus treats a deep link that lands on another site's front page as wounded and resurrects it.
- **Being polite to the Internet Archive.** At most 4 lookups at a time, with back-off when it asks us to slow down.

## Accomplishments that we're proud of
- Paste an essay, and a GeoCities link from the 1990s comes back as its 9 October 1999 snapshot, with the essay rewritten around it.
- The server function blocks localhost, private and cloud-metadata addresses, DNS-rebinding tricks and oversized batches, verified on the live deployment.

## What we learned
Steering plus specs made Kiro's output match the architecture from the first task, and hooks made security review continuous instead of a last-day chore. Specs and mocked tests still need a live run: the worst bugs only appeared against the real network.

## What's next for Lazarus
- A GitHub Action that opens a pull request fixing dead links in a repo's docs.
- A browser extension that checks the page you are writing in.
- Saving a fresh Wayback snapshot of links that are still alive, so they can be raised later.

## Try it
**https://lazarus-bice.vercel.app** (any modern browser). Sample inputs are in the repo's `samples/` folder.
```

**Built with**

```
kiro, kiro-cli, typescript, react, vite, vercel, undici, vitest, internet-archive, wayback-machine
```

**"Try it out" links**

```
https://lazarus-bice.vercel.app
https://github.com/Udayasaran-kumar/lazarus
```

**Video demo link:** **YOU:** the YouTube link (Public). See VIDEO.md.

---

## 3. Other form fields

**Code repository** (must be public, with the licence in About and `/.kiro` at the root)

```
https://github.com/Udayasaran-kumar/lazarus
```

**Testing instructions**

```
No login needed. Open https://lazarus-bice.vercel.app, paste the contents of samples/README-with-dead-links.md from the repo (or any text with links), and click "Summon the Dead". After a few seconds the graveyard shows dead, resurrected and living links. Choose Replace or Append and click "Rewrite Text" to get the fixed text, or "Download CSV" for a report. You can also drop samples/bookmarks.html onto the page.
```

**Pre-existing code / AI tools**

```
New project, started on November 25, 2026, during the submission period. Built with Kiro (kiro-cli 3.6.0: steering, two specs, hooks). Claude Code drafted the steering files, reviewed Kiro's code, ran live tests and made a few integration fixes by hand; each is listed in the README and the git history. Open-source libraries: React, Vite, undici, Vitest, @vercel/node.
```

---

## Before you press Submit

- [ ] **YOU (go-ahead):** make the GitHub repo public (Apache-2.0 licence is in; `.kiro` is committed and not ignored)
- [ ] Video under 3 minutes, Public on YouTube, shows a spec, a hook and steering on screen
- [ ] Category: Resurrection
- [ ] Gallery images (graveyard, resurrected spirit, rewritten text, the spec, the hook)
- [ ] Optional bonus: blog post that says it was written for Kiroween 2026; social post starting with #KiroweenHackathon26
