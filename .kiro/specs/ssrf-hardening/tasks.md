# SSRF Hardening — Tasks

## Task 1 — Write regression tests (red)

- [x] 1.1 Add zone-ID test: `isPrivateIp('fe80::1%eth0')` → `true`
- [x] 1.2 Add malformed IPv4 tests: `isPrivateIp('999.0.0.1')` and `isPrivateIp('abc')` → `true`
- [x] 1.3 Add multicast IPv4 boundary tests: `224.0.0.1` → `true`, `239.255.255.255` → `true`
- [x] 1.4 Add reserved IPv4 boundary tests: `240.0.0.1` → `true`, `255.255.255.255` → `true`
- [x] 1.5 Add IPv6 unspecified test: `isPrivateIp('::')` → `true`
- [x] 1.6 Add IPv6 multicast test: `isPrivateIp('ff02::1')` → `true`
- [x] 1.7 Add NAT64 blocked test: `isPrivateIp('64:ff9b::a00:1')` (embeds `10.0.0.1`) → `true`
- [x] 1.8 Add NAT64 allowed test: `isPrivateIp('64:ff9b::808:808')` (embeds `8.8.8.8`) → `false`
- [x] 1.9 Add DNS rebinding test in `api/lib/ssrf-dispatcher.test.ts` showing the connection uses only the validated address (mock `dns.lookup` to verify the callback receives the pre-resolved IP, not a second hostname resolution)

## Task 2 — Fix fail-closed parsing (`api/lib/validate.ts`)

- [x] 2.1 Change `expandIpv6` to strip zone identifiers (`%...` suffix) before parsing
- [x] 2.2 Change `isPrivateIp` to return `true` when `expandIpv6` returns `null`
- [x] 2.3 Change `ipv4ToInt` / `isPrivateIpv4` to return `true` (blocked) when parsing fails

## Task 3 — Add missing blocked ranges (`api/lib/validate.ts`)

- [x] 3.1 Add `224.0.0.0/4` (multicast) to `IPV4_BLOCKED_RANGES`
- [x] 3.2 Add `240.0.0.0/4` (reserved, covers through `255.255.255.255`) to `IPV4_BLOCKED_RANGES`
- [x] 3.3 Block `::` (all-zeros IPv6 unspecified) in `isPrivateIp`
- [x] 3.4 Block `ff00::/8` (IPv6 multicast) in `isPrivateIp`
- [x] 3.5 Block `64:ff9b::/96` (NAT64) with private embedded IPv4 in `isPrivateIp`; allow when embedded IPv4 is public

## Task 4 — DNS rebinding mitigation (`api/check.ts` + `undici`)

- [x] 4.1 Add `undici` as a production dependency (`package.json`)
- [x] 4.2 Create `api/lib/ssrf-dispatcher.ts` exporting `createSsrfSafeLookup` (the hook factory) and `createSsrfSafeAgent` (the undici `Agent`); hook resolves the hostname, validates all addresses with `isPrivateIp`, throws on any private address, and calls back with only the validated address
- [x] 4.3 Pass the agent as the `dispatcher` option to every `fetch` call in `api/check.ts`
- [x] 4.4 Keep `dnsPreCheck` as an early-exit check (structured `{ blocked, reason }` return before a connection is attempted)

## Task 5 — Verify

- [x] 5.1 `npm test` passes with all new tests green and no existing tests broken (182/182)
- [x] 5.2 `npm run typecheck` exits clean

## Follow-up note — undici fetch/Agent version coupling (resolved)

**Problem observed in live run:** `api/check.ts` was passing an undici `Agent`
as the `dispatcher` option to Node's built-in global `fetch`.  Because Node
bundles its own copy of undici internally, the global `fetch` and the imported
`Agent` came from different undici instances.  The mismatch caused every
request to fail with `UND_ERR_INVALID_ARG: invalid onRequestStart method`,
making every public URL report as dead with reason `connection_refused`.

**Fix:** import `fetch` from `'undici'` explicitly in `api/check.ts` so both
`fetch` and `Agent` come from the same package instance.  The `@ts-expect-error`
suppressing the DOM-types mismatch was also removed because undici's own types
accept `dispatcher`.

**Regression test:** `api/check.test.ts` asserts that the undici `fetch` mock
is called with a `dispatcher` property on every invocation.
