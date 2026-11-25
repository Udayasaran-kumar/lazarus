import { describe, it, expect } from 'vitest'
import { classifyStatus } from './classify'
import type { CheckResponse, SoftFailResult } from './types'

function resp(overrides: Partial<CheckResponse> = {}): CheckResponse {
  return {
    url: 'https://example.com',
    httpStatus: 200,
    finalUrl: 'https://example.com',
    ...overrides,
  }
}

function softFail(isSoftFail: boolean): SoftFailResult {
  return isSoftFail ? { isSoftFail: true, reason: 'page not found in title' } : { isSoftFail: false }
}

describe('classifyStatus', () => {
  // HTTP 2xx without soft-fail → alive
  it('returns alive for HTTP 200 without soft-fail', () => {
    expect(classifyStatus(resp({ httpStatus: 200 }))).toBe('alive')
  })

  it('returns alive for HTTP 201', () => {
    expect(classifyStatus(resp({ httpStatus: 201 }))).toBe('alive')
  })

  it('returns alive for HTTP 204', () => {
    expect(classifyStatus(resp({ httpStatus: 204 }))).toBe('alive')
  })

  it('returns alive for HTTP 206', () => {
    expect(classifyStatus(resp({ httpStatus: 206 }))).toBe('alive')
  })

  // HTTP 2xx with soft-fail → wounded
  it('returns wounded for HTTP 200 with soft-fail', () => {
    expect(classifyStatus(resp({ httpStatus: 200 }), softFail(true))).toBe('wounded')
  })

  it('returns wounded for HTTP 203 with soft-fail', () => {
    expect(classifyStatus(resp({ httpStatus: 203 }), softFail(true))).toBe('wounded')
  })

  // HTTP 404, 410 → dead
  it('returns dead for HTTP 404', () => {
    expect(classifyStatus(resp({ httpStatus: 404 }))).toBe('dead')
  })

  it('returns dead for HTTP 410', () => {
    expect(classifyStatus(resp({ httpStatus: 410 }))).toBe('dead')
  })

  // DNS failure, connection refused → dead
  it('returns dead for DNS failure reason', () => {
    expect(classifyStatus(resp({ httpStatus: null, reason: 'dns' }))).toBe('dead')
  })

  it('returns dead for connection_refused reason', () => {
    expect(classifyStatus(resp({ httpStatus: null, reason: 'connection_refused' }))).toBe('dead')
  })

  it('returns dead for ssrf_blocked reason', () => {
    expect(classifyStatus(resp({ httpStatus: null, reason: 'ssrf_blocked' }))).toBe('dead')
  })

  it('returns dead for invalid_url reason', () => {
    expect(classifyStatus(resp({ httpStatus: null, reason: 'invalid_url' }))).toBe('dead')
  })

  // HTTP 5xx → wounded
  it('returns wounded for HTTP 500', () => {
    expect(classifyStatus(resp({ httpStatus: 500 }))).toBe('wounded')
  })

  it('returns wounded for HTTP 502', () => {
    expect(classifyStatus(resp({ httpStatus: 502 }))).toBe('wounded')
  })

  it('returns wounded for HTTP 503', () => {
    expect(classifyStatus(resp({ httpStatus: 503 }))).toBe('wounded')
  })

  it('returns wounded for HTTP 504', () => {
    expect(classifyStatus(resp({ httpStatus: 504 }))).toBe('wounded')
  })

  it('returns wounded for HTTP 599', () => {
    expect(classifyStatus(resp({ httpStatus: 599 }))).toBe('wounded')
  })

  // Timeout reason → wounded
  it('returns wounded for timeout reason', () => {
    expect(classifyStatus(resp({ httpStatus: null, reason: 'timeout' }))).toBe('wounded')
  })

  // Redirect chain ≥ 6 hops → wounded
  it('returns wounded for too_many_redirects reason', () => {
    expect(classifyStatus(resp({ httpStatus: null, reason: 'too_many_redirects' }))).toBe('wounded')
  })

  // HTTP 3xx redirects themselves are not expected to be returned (server follows them)
  // but if they do come back, treat as unknown
  it('returns unknown for HTTP 301 (redirect not followed)', () => {
    expect(classifyStatus(resp({ httpStatus: 301 }))).toBe('unknown')
  })

  it('returns unknown for HTTP 302', () => {
    expect(classifyStatus(resp({ httpStatus: 302 }))).toBe('unknown')
  })

  // HTTP 4xx other than 404/410 → unknown
  it('returns unknown for HTTP 400', () => {
    expect(classifyStatus(resp({ httpStatus: 400 }))).toBe('unknown')
  })

  it('returns unknown for HTTP 401', () => {
    expect(classifyStatus(resp({ httpStatus: 401 }))).toBe('unknown')
  })

  it('returns unknown for HTTP 403', () => {
    expect(classifyStatus(resp({ httpStatus: 403 }))).toBe('unknown')
  })

  it('returns unknown for HTTP 429', () => {
    expect(classifyStatus(resp({ httpStatus: 429 }))).toBe('unknown')
  })

  // Any unlisted HTTP status → unknown
  it('returns unknown for HTTP 100', () => {
    expect(classifyStatus(resp({ httpStatus: 100 }))).toBe('unknown')
  })

  it('returns unknown for HTTP 999', () => {
    expect(classifyStatus(resp({ httpStatus: 999 }))).toBe('unknown')
  })

  // null httpStatus with unknown reason
  it('returns unknown for null httpStatus with unknown reason', () => {
    expect(classifyStatus(resp({ httpStatus: null, reason: 'some_other_reason' }))).toBe('unknown')
  })

  it('returns unknown for null httpStatus with no reason', () => {
    expect(classifyStatus(resp({ httpStatus: null }))).toBe('unknown')
  })
})
