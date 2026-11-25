/**
 * Regression test: api/check.ts must import fetch from 'undici', not use the
 * global Node fetch, so that the undici Agent dispatcher is recognised and
 * does not throw UND_ERR_INVALID_ARG ('invalid onRequestStart method').
 *
 * The test verifies this by mocking undici's fetch and asserting it is called
 * with a 'dispatcher' property, confirming the fetch and Agent come from the
 * same undici package instance.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// Module-level mocks must be declared with vi.mock at the top level so Vitest
// can hoist them before any imports are executed.
// ---------------------------------------------------------------------------

// Capture calls made to undici's fetch across the test.
const fetchCalls: { url: string; init: Record<string, unknown> }[] = []

vi.mock('undici', async (importOriginal) => {
  const original = await importOriginal<typeof import('undici')>()
  return {
    ...original,
    fetch: vi.fn(async (url: string, init: Record<string, unknown>) => {
      fetchCalls.push({ url, init })
      // Minimal HEAD-like response: 200, no redirect, no body.
      return {
        status: 200,
        headers: { get: (_name: string) => null },
        body: null,
      }
    }),
  }
})

// Mock dns/promises at module level to avoid 'Cannot redefine property' errors
// that occur when trying to spyOn a non-configurable property at runtime.
vi.mock('dns/promises', () => ({
  default: {
    lookup: vi.fn(async () => [{ address: '93.184.216.34', family: 4 }]),
  },
}))

describe('api/check.ts — undici fetch regression', () => {
  beforeEach(() => {
    fetchCalls.length = 0
  })

  it('calls undici fetch (not global fetch) with a dispatcher option', async () => {
    // Dynamically import check.ts so it picks up the mocked modules.
    const { default: handler } = await import('./check')

    let responseBody: unknown
    const fakeReq = {
      method: 'POST',
      body: { urls: ['https://example.com/'] },
    } as never

    const fakeRes = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn((body: unknown) => {
        responseBody = body
      }),
    }

    await handler(fakeReq, fakeRes as never)

    // Handler must not have returned a 4xx/5xx error response
    expect(fakeRes.status).not.toHaveBeenCalledWith(400)
    expect(fakeRes.status).not.toHaveBeenCalledWith(500)

    // undici's fetch must have been called at least once
    expect(fetchCalls.length).toBeGreaterThan(0)

    // Every call must carry a 'dispatcher' — this is the undici Agent.
    // The global Node fetch does not accept 'dispatcher' and throws
    // UND_ERR_INVALID_ARG when it receives one from a different undici instance.
    for (const call of fetchCalls) {
      expect(call.init).toHaveProperty('dispatcher')
      expect(call.init['dispatcher']).toBeDefined()
    }

    // Sanity: the result for example.com should be 'alive'
    const body = responseBody as { results: { url: string; status: string }[] }
    const result = body.results.find((r) => r.url === 'https://example.com/')
    expect(result?.status).toBe('alive')
  })
})
