# SSRF Hardening — Design

## Problem summary

Three independent defects allow requests to reach private or reserved addresses:

1. **Fail-open parsing** — `isPrivateIp` returns `false` (allow) for any input it cannot parse (zone-ID addresses, malformed IPv4).
2. **Missing blocked ranges** — multicast (`224.0.0.0/4`, `ff00::/8`), reserved (`240.0.0.0/4`), unspecified (`::`, `0.0.0.0/8`), and NAT64 (`64:ff9b::/96` with private embedded IPv4) are absent from the block lists.
3. **DNS rebinding (TOCTOU)** — `dnsPreCheck` validates one resolution; `fetch` performs a second independent resolution at connection time, so a malicious DNS server can serve a private IP on the second query.

## Approach

### 1 — Fail-closed parsing (`api/lib/validate.ts`)

- `ipv4ToInt`: return a sentinel that `isPrivateIpv4` treats as private when the input is not exactly four decimal octets.
- `expandIpv6`: strip zone identifiers (`%...`) before parsing, then return `null` for anything still unparseable; callers treat `null` as private.
- `isPrivateIp`: check `expanded === null` and return `true`.

### 2 — Complete blocked ranges (`api/lib/validate.ts`)

Add to `IPV4_BLOCKED_RANGES`:
- `224.0.0.0/4` — multicast
- `240.0.0.0/4` — reserved (covers `240.0.0.0` through `255.255.255.255`)

Add to IPv6 checks in `isPrivateIp`:
- `::` (all-zeros unspecified address, `expanded === '0'.repeat(32)`)
- `ff00::/8` — multicast (first byte `0xff`)
- `64:ff9b::/96` — NAT64 well-known prefix; extract the embedded IPv4 from the last 32 bits and re-check with `isPrivateIpv4`

### 3 — DNS rebinding mitigation (`api/check.ts`)

Replace global `fetch` calls with an **undici** `Agent` whose `connect.lookup` hook:
1. Resolves the hostname with `dns.lookup`.
2. Calls `isPrivateIp` on every returned address.
3. Throws if any address is private.
4. Calls the callback with the **single validated address**, preventing the OS from performing a second independent resolution at connection time.

The existing `dnsPreCheck` is kept for the early-reject path (returns a structured `{ blocked, reason }` to the caller before spending a full connection budget). The undici dispatcher provides the TOCTOU-safe guarantee at the socket level even if `dnsPreCheck` were removed.

```
resolve → validate → pass validated address to TCP layer
                            ↑
                   undici connect.lookup
```

`undici` is added as a production dependency. The `Agent` is constructed once at module scope and passed as the `dispatcher` option to every `fetch` call in `api/check.ts`.

## Files changed

| File | Change |
|---|---|
| `api/lib/validate.ts` | Fail-closed parsing; add missing IPv4 and IPv6 ranges |
| `api/lib/validate.test.ts` | Regression tests for all new cases |
| `api/check.ts` | Add undici `Agent` dispatcher; keep `dnsPreCheck` as early-exit |
| `package.json` | Add `undici` dependency |
