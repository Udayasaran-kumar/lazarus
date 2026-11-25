import { describe, it, expect } from 'vitest'
import { detectSoftFail } from './softfail'

const originalUrl = 'https://example.com/articles/some-deep-path'

describe('detectSoftFail — keyword detection', () => {
  it('detects "page not found" in <title>', () => {
    const html = '<html><head><title>Page Not Found</title></head><body></body></html>'
    const result = detectSoftFail(originalUrl, originalUrl, html, 'text/html')
    expect(result.isSoftFail).toBe(true)
    expect(result.reason).toBeTruthy()
  })

  it('detects "404" in <h1>', () => {
    const html = '<html><head><title>Oops</title></head><body><h1>404 Error</h1></body></html>'
    const result = detectSoftFail(originalUrl, originalUrl, html, 'text/html')
    expect(result.isSoftFail).toBe(true)
  })

  it('detects "doesn\'t exist" in <title>', () => {
    const html = "<html><head><title>That page doesn't exist</title></head></html>"
    const result = detectSoftFail(originalUrl, originalUrl, html, 'text/html')
    expect(result.isSoftFail).toBe(true)
  })

  it('detects "no longer available" in <title>', () => {
    const html = '<html><head><title>This content is no longer available</title></head></html>'
    const result = detectSoftFail(originalUrl, originalUrl, html, 'text/html')
    expect(result.isSoftFail).toBe(true)
  })

  it('detects "has been removed" in <h2>', () => {
    const html = '<html><head><title>Site</title></head><body><h2>This page has been removed</h2></body></html>'
    const result = detectSoftFail(originalUrl, originalUrl, html, 'text/html')
    expect(result.isSoftFail).toBe(true)
  })

  it('returns isSoftFail: false for a normal page title', () => {
    const html = '<html><head><title>Welcome to My Blog</title></head><body><h1>Latest Posts</h1></body></html>'
    const result = detectSoftFail(originalUrl, originalUrl, html, 'text/html')
    expect(result.isSoftFail).toBe(false)
  })

  it('populates reason when isSoftFail is true', () => {
    const html = '<html><head><title>404 Page Not Found</title></head></html>'
    const result = detectSoftFail(originalUrl, originalUrl, html, 'text/html')
    expect(result.isSoftFail).toBe(true)
    expect(typeof result.reason).toBe('string')
    expect((result.reason ?? '').length).toBeGreaterThan(0)
  })
})

describe('detectSoftFail — redirect to homepage detection', () => {
  it('flags redirect from /article/deep/path to / as soft-fail', () => {
    const html = '<html><head><title>Home</title></head></html>'
    const result = detectSoftFail(
      'https://example.com/articles/deep/path',
      'https://example.com/',
      html,
      'text/html',
    )
    expect(result.isSoftFail).toBe(true)
  })

  it('flags redirect to /index.html as soft-fail', () => {
    const html = '<html><head><title>Home</title></head></html>'
    const result = detectSoftFail(
      'https://example.com/blog/post/123',
      'https://example.com/index.html',
      html,
      'text/html',
    )
    expect(result.isSoftFail).toBe(true)
  })

  it('does NOT flag redirect to same path as soft-fail', () => {
    const html = '<html><head><title>Article</title></head></html>'
    const result = detectSoftFail(
      'https://example.com/articles/deep',
      'https://example.com/articles/deep',
      html,
      'text/html',
    )
    expect(result.isSoftFail).toBe(false)
  })

  it('does NOT flag redirect if original path was already shallow', () => {
    const html = '<html><head><title>Home</title></head></html>'
    const result = detectSoftFail(
      'https://example.com/page',
      'https://example.com/',
      html,
      'text/html',
    )
    expect(result.isSoftFail).toBe(false)
  })
})

describe('detectSoftFail — cross-domain redirect to shallower path', () => {
  it('flags cross-domain redirect to shallower path as soft-fail', () => {
    const html = '<html><head><title>Other Site</title></head></html>'
    const result = detectSoftFail(
      'https://example.com/articles/2019/my-post',
      'https://other-domain.com/',
      html,
      'text/html',
    )
    expect(result.isSoftFail).toBe(true)
  })

  it('does NOT flag same-domain redirect to deeper path', () => {
    const html = '<html><head><title>Article</title></head></html>'
    const result = detectSoftFail(
      'https://example.com/articles',
      'https://example.com/articles/2019/my-post',
      html,
      'text/html',
    )
    expect(result.isSoftFail).toBe(false)
  })
})

describe('detectSoftFail — null body', () => {
  it('skips body-based checks when bodyHtml is null', () => {
    // No redirect either, so should return false
    const result = detectSoftFail(originalUrl, originalUrl, null, 'text/html')
    expect(result.isSoftFail).toBe(false)
  })

  it('still detects redirect-to-homepage with null body', () => {
    const result = detectSoftFail(
      'https://example.com/articles/deep/path',
      'https://example.com/',
      null,
      'text/html',
    )
    expect(result.isSoftFail).toBe(true)
  })
})

describe('detectSoftFail without a page body (the API never sends bodies)', () => {
  it('flags a dead GeoCities page that now redirects to another site\'s home page', () => {
    const r = detectSoftFail('http://www.geocities.com/SiliconValley/', 'https://www.yahoo.com/', null, '')
    expect(r.isSoftFail).toBe(true)
  })
  it('does not flag a link that was not redirected', () => {
    const r = detectSoftFail('https://example.com/docs/page', 'https://example.com/docs/page', null, '')
    expect(r.isSoftFail).toBe(false)
  })
})
