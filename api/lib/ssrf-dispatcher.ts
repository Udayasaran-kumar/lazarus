/**
 * SSRF-safe undici dispatcher for api/check.ts.
 *
 * The `connect.lookup` hook closes the DNS TOCTOU window by:
 *   1. Resolving the hostname with dns.lookup (all addresses).
 *   2. Calling isPrivateIp on every returned address — blocking if any is private.
 *   3. Passing only the first validated address back to undici, so the OS
 *      cannot perform a second independent resolution at TCP-connect time.
 */

import dns from 'dns/promises'
import type { LookupAllOptions, LookupAddress } from 'dns'
import { Agent } from 'undici'
import { isPrivateIp } from './validate.js'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  addresses: LookupAddress[],
) => void

export type SsrfSafeLookup = (
  hostname: string,
  options: LookupAllOptions,
  callback: LookupCallback,
) => void

// ---------------------------------------------------------------------------
// Lookup hook factory
// ---------------------------------------------------------------------------

/**
 * Returns a `connect.lookup` function suitable for use with an undici `Agent`.
 *
 * Exported separately from `createSsrfSafeAgent` so it can be tested in
 * isolation without opening real network connections.
 */
export function createSsrfSafeLookup(): SsrfSafeLookup {
  return function ssrfSafeLookup(
    hostname: string,
    _options: LookupAllOptions,
    callback: LookupCallback,
  ): void {
    dns
      .lookup(hostname, { all: true })
      .then((addresses) => {
        if (!addresses || addresses.length === 0) {
          callback(new Error(`SSRF: DNS returned no addresses for ${hostname}`) as NodeJS.ErrnoException, [])
          return
        }

        // Reject if ANY returned address is private or unparseable.
        // This prevents the OS from choosing a private address from a mixed
        // response, and closes the DNS rebinding window for all addresses.
        for (const { address } of addresses) {
          if (isPrivateIp(address)) {
            const err = Object.assign(
              new Error(`SSRF: blocked address ${address} for hostname ${hostname}`),
              { code: 'SSRF_BLOCKED' },
            ) as NodeJS.ErrnoException
            callback(err, [])
            return
          }
        }

        // Pass back a single validated address so undici never calls
        // getaddrinfo again for this connection.
        const first = addresses[0]
        callback(null, [{ address: first.address, family: first.family }])
      })
      .catch((err: Error) => {
        callback(
          Object.assign(err, { code: (err as NodeJS.ErrnoException).code ?? 'ENOTFOUND' }) as NodeJS.ErrnoException,
          [],
        )
      })
  }
}

// ---------------------------------------------------------------------------
// Module-level singleton dispatcher
// ---------------------------------------------------------------------------

/**
 * Create an undici `Agent` whose `connect.lookup` hook validates every DNS
 * result before allowing a TCP connection.  Pass this as the `dispatcher`
 * option to every `fetch` call in api/check.ts.
 */
export function createSsrfSafeAgent(): Agent {
  return new Agent({
    connect: {
      lookup: createSsrfSafeLookup(),
    },
  })
}
