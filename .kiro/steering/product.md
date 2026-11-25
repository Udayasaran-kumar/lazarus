---
inclusion: always
---

# Product: Lazarus

**One line:** Lazarus brings dead links back to life.

## Problem

Links rot. Pew Research Center (May 2024, "When Online Content Disappears") found that 38% of web pages that existed in 2013 were no longer accessible a decade later, and that about a quarter of pages that existed at any point between 2013 and 2023 were gone. Students' citations, blog posts, docs, wikis, bookmark collections and READMEs quietly fill with 404s. Fixing them by hand means checking each link, searching the Internet Archive, and editing the text.

## Audience

People who maintain writing with many links: students and researchers (citations), technical writers and open-source maintainers (docs and READMEs), bloggers, Wikipedia editors, and anyone with an old bookmarks file.

## What it does

1. **Summon:** the user pastes text (Markdown, HTML or plain text), pastes a list of URLs, or drops a browser bookmarks export (`bookmarks.html`). Lazarus extracts every http(s) link.
2. **Examine:** each link is checked. Status is one of: **alive**, **dead** (404/410, DNS failure, connection refused), **wounded** (timeouts, 5xx, redirects to a home page, or a "soft 404" page), or **unknown**.
3. **Resurrect:** for each dead or wounded link, Lazarus finds the closest Internet Archive (Wayback Machine) snapshot to when the link was likely written, and shows its date.
4. **Return:** the user gets the same text back with dead links replaced by archive links (or kept with an "(archived)" link next to them, user's choice), plus a CSV report. Nothing is changed without the user seeing it.

## Experience and theme (Kiroween, Resurrection category)

- The results are a **graveyard**: every dead link is a tombstone with its URL and "died" status; resurrected links rise as glowing spirits with the snapshot date. Alive links are shown as a short, calm list.
- Spooky but readable: dark theme, high contrast, accessible (keyboard navigation, screen-reader labels, honours `prefers-reduced-motion`). Theme must never hide information.
- Works with no account and no API key. Fast for 200 links.

## Non-goals

- No crawling whole websites. No storing users' text on a server. No login.
- Lazarus never invents a replacement URL: it only offers archive snapshots that actually exist, or the redirect target the server itself gave.
