# Demo video: Lazarus

**Rules:** under 3 minutes (judges may stop at 3:00), public on YouTube, shows the app working. No copyrighted music or third-party trademarks. **Target: 2:30–2:50.**

From the judges' Nov 26 email: show it working in the first 10–15 seconds, cut all waiting, don't type live (paste), one strong example, and **show a spec, a hook or the steering docs on screen**.

## Before recording

- Chrome at about 1440x900, no other tabs, bookmarks bar hidden.
- Tab 1: https://lazarus-bice.vercel.app
- Tab 2: the GitHub repo open on `.kiro/` (or Kiro / your editor showing `.kiro/specs/lazarus-core/requirements.md`, `.kiro/hooks/ssrf-review-on-api-save.json` and `.kiro/steering/tech.md`).
- Copy `samples/README-with-dead-links.md` to the clipboard, ready to paste.

## Script

| Time | On screen | Say |
|---|---|---|
| 0:00–0:12 | Paste the text, click **Summon the Dead**, cut to the graveyard | "This is Lazarus. Paste anything with links, and it raises the dead ones from the Internet Archive." |
| 0:12–0:30 | Tombstones and spirits | "Links die. Pew found 38% of pages from 2013 are gone. Students' citations, docs and old posts fill up with 404s." |
| 0:30–0:55 | The GeoCities spirit, "Archived 9 October 1999"; a tombstone opened | "This GeoCities link doesn't 404, it quietly redirects to Yahoo's home page. Lazarus spots that soft death and brings back the real page from 1999. This one has no snapshot, so it stays buried: Lazarus never invents a link." |
| 0:55–1:15 | Replace mode → **Rewrite Text** → the rewritten text; **Download CSV** | "One click gives my text back with the archive links swapped in, or a CSV report." |
| 1:15–1:45 | `.kiro/steering/` then `.kiro/specs/lazarus-core/requirements.md` and `tasks.md` | "It was built with Kiro. Steering files set the product and security rules first. Kiro's spec mode turned them into 17 requirements and 30 tasks, and Kiro built every task, tests first." |
| 1:45–2:15 | `.kiro/specs/ssrf-hardening/bugfix.md`, then the hook file | "The link checker fetches addresses people type, so it must never reach private networks. A review found three gaps; Kiro's bugfix spec wrote regression tests and fixed them. This agent hook re-checks the security rules every time the server code changes." |
| 2:15–2:35 | Terminal or browser: `curl` the live `/api/check` with `http://localhost/` and `http://169.254.169.254/` and show `"reason":"ssrf_blocked"` | "And it holds on the live site: local and cloud-metadata addresses are refused before any connection is made." |
| 2:35–2:50 | The graveyard | "Lazarus. Bring dead links back to life." |

## After recording

1. Cut the waits (checking takes a few seconds), trim start and end, check it's under 3:00.
2. YouTube title: **"Lazarus: bring dead links back to life (built with Kiro) #Kiroween"**, Public, not made for kids. English captions.
3. Check the link in an incognito window, paste it into Devpost.
4. Take 5 stills for the gallery from the video.

The command for the 2:15 shot (paste it, don't type it):

```bash
curl -s https://lazarus-bice.vercel.app/api/check -H 'content-type: application/json' -d '{"urls":["http://localhost/","http://169.254.169.254/latest/meta-data/"]}'
```
