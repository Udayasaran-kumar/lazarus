# Bugfix Requirements Document

## Introduction

Three SSRF security defects were found in `api/check.ts` and `api/lib/validate.ts` during code review against the SSRF rules in the tech steering document. Each defect could allow a crafted request to reach private or reserved network resources that should be unreachable:

1. **Fail-open on unparseable addresses** — both `isPrivateIp` and `isPrivateIpv4` return `false` (allow) when given input they cannot interpret, instead of blocking it.
2. **Missing blocked IP ranges** — several multicast, reserved, and NAT64 ranges are absent from the block list, so addresses in those ranges are incorrectly treated as public.
3. **DNS rebinding (TOCTOU)** — the DNS pre-check resolves the hostname once, but `fetch` performs a second independent resolution when opening the TCP connection. A malicious DNS server can pass the check on the first query and serve a private IP on the second.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN `expandIpv6` receives an IPv6 address it cannot parse (e.g. a zone-ID address like `fe80::1%eth0`) THEN the system returns `null` and `isPrivateIp` returns `false`, treating the address as public

1.2 WHEN `ipv4ToInt` receives a malformed IPv4 string (e.g. `999.0.0.1` or `abc`) THEN the system returns `NaN` and `isPrivateIpv4` returns `false`, treating the address as public

1.3 WHEN `isPrivateIp` is called with a multicast IPv4 address in `224.0.0.0/4` THEN the system returns `false` because the range is absent from `IPV4_BLOCKED_RANGES`

1.4 WHEN `isPrivateIp` is called with a reserved IPv4 address in `240.0.0.0/4` (including `255.255.255.255`) THEN the system returns `false` because the range is absent from `IPV4_BLOCKED_RANGES`

1.5 WHEN `isPrivateIp` is called with the IPv6 unspecified address `::` THEN the system returns `false` because the all-zeros address is not explicitly blocked

1.6 WHEN `isPrivateIp` is called with an IPv6 multicast address in `ff00::/8` (e.g. `ff02::1`) THEN the system returns `false` because the range is not checked

1.7 WHEN `isPrivateIp` is called with a NAT64 address in `64:ff9b::/96` that embeds a private IPv4 (e.g. `64:ff9b::192.168.0.1`) THEN the system returns `false` because the NAT64 prefix is not checked

1.8 WHEN `dnsPreCheck` resolves a hostname and approves it, and then `fetch` performs a second independent DNS resolution to open the TCP connection THEN the system makes a network connection to whatever address the OS resolves at connection time, which a malicious DNS server can change to a private IP after the check passes (DNS rebinding / TOCTOU)

### Expected Behavior (Correct)

2.1 WHEN `expandIpv6` cannot parse an IPv6 address THEN the system SHALL treat the address as blocked and `isPrivateIp` SHALL return `true`

2.2 WHEN `ipv4ToInt` receives a malformed IPv4 string THEN the system SHALL treat the address as blocked and `isPrivateIpv4` SHALL return `true`

2.3 WHEN `isPrivateIp` is called with any address in `224.0.0.0/4` THEN the system SHALL return `true`

2.4 WHEN `isPrivateIp` is called with any address in `240.0.0.0/4` (including `255.255.255.255`) THEN the system SHALL return `true`

2.5 WHEN `isPrivateIp` is called with the IPv6 unspecified address `::` THEN the system SHALL return `true`

2.6 WHEN `isPrivateIp` is called with any IPv6 multicast address in `ff00::/8` THEN the system SHALL return `true`

2.7 WHEN `isPrivateIp` is called with a NAT64 address in `64:ff9b::/96` that embeds a private IPv4 THEN the system SHALL return `true`; when it embeds a public IPv4 THEN the system SHALL return `false`

2.8 WHEN the API checks a URL, THEN the system SHALL resolve the hostname exactly once, validate every returned address with `isPrivateIp`, and pass only the validated address to the TCP layer so that no second OS-level DNS resolution can occur for that connection

### Unchanged Behavior (Regression Prevention)

3.1 WHEN `isPrivateIp` is called with a well-formed public IPv4 address (e.g. `8.8.8.8`, `1.1.1.1`, `93.184.216.34`) THEN the system SHALL CONTINUE TO return `false`

3.2 WHEN `isPrivateIp` is called with a public IPv6 address (e.g. `2001:4860:4860::8888`) THEN the system SHALL CONTINUE TO return `false`

3.3 WHEN `isPrivateIp` is called with a NAT64 address in `64:ff9b::/96` that embeds a public IPv4 (e.g. `64:ff9b::8.8.8.8`) THEN the system SHALL CONTINUE TO return `false`

3.4 WHEN `validateUrl` is called with a valid `http` or `https` URL on port 80, 443, or no port THEN the system SHALL CONTINUE TO return `{ valid: true }`

3.5 WHEN `validateBatch` is called with a batch of 1–25 URLs THEN the system SHALL CONTINUE TO return `{ valid: true }`

3.6 WHEN `validateBatch` is called with an empty batch or a batch of more than 25 URLs THEN the system SHALL CONTINUE TO return `{ valid: false }` with a reason

3.7 WHEN the API receives a valid POST request with up to 25 public URLs THEN the system SHALL CONTINUE TO check them and return `{ results: [...] }` with the shape `{ url, status, httpStatus, finalUrl, reason }`

3.8 WHEN the API follows a redirect chain THEN the system SHALL CONTINUE TO enforce a maximum of 5 hops, an 8-second timeout per URL, and HEAD→GET fallback on 405/403/501
