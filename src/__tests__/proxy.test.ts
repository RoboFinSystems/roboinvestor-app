import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { proxy } from '../proxy'

const connectSrc = (res: Response) =>
  (res.headers.get('content-security-policy') ?? '')
    .split('; ')
    .find((d) => d.startsWith('connect-src')) ?? ''

describe('proxy CSP connect-src', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('allows the API this deployment is configured for', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_ROBOSYSTEMS_API_URL', 'https://api.corp.example/v1')
    const res = proxy(new NextRequest('https://ledger.corp.example/home'))
    expect(connectSrc(res)).toContain('https://api.corp.example')
    expect(connectSrc(res)).not.toContain('/v1')
  })

  it('ignores an unreplaced placeholder', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv(
      'NEXT_PUBLIC_ROBOSYSTEMS_API_URL',
      '__PLACEHOLDER_ROBOSYSTEMS_API_URL__'
    )
    const res = proxy(new NextRequest('https://roboinvestor.ai/home'))
    expect(connectSrc(res)).not.toContain('PLACEHOLDER')
  })
  it('allows the storage endpoint this deployment is configured for', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_S3_ENDPOINT_URL', 'http://localhost:8333')
    const res = proxy(new NextRequest('https://roboinvestor.ai/comparison'))
    expect(connectSrc(res).split(' ')).toContain('http://localhost:8333')
  })

  it('ignores an unreplaced storage placeholder', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_S3_ENDPOINT_URL', '__PLACEHOLDER_S3_ENDPOINT_URL__')
    const res = proxy(new NextRequest('https://roboinvestor.ai/comparison'))
    expect(connectSrc(res)).not.toContain('PLACEHOLDER')
  })

  it('allows a stored document to be read from its presigned link', () => {
    vi.stubEnv('NODE_ENV', 'production')
    const res = proxy(new NextRequest('https://roboinvestor.ai/comparison'))
    expect(connectSrc(res)).toContain('https://*.s3.amazonaws.com')
    expect(connectSrc(res)).toContain('https://*.s3.us-east-1.amazonaws.com')
  })
})

describe('proxy CSP connect-src (as the deployed server receives the request)', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  // A production server reports its own listen address in nextUrl, whatever
  // Host the browser sent, so the hostname cannot mean "running locally".
  it('serves the production policy to a request that reaches it as localhost', () => {
    vi.stubEnv('NODE_ENV', 'production')
    const res = proxy(
      new NextRequest('http://localhost:3000/home', {
        headers: { host: 'roboinvestor.ai' },
      })
    )
    expect(connectSrc(res)).toContain('https://api.robosystems.ai')
    expect(connectSrc(res)).not.toContain('http://localhost:*')
  })
})

describe.each(['production', 'development'])('the %s policy', (env) => {
  afterEach(() => vi.unstubAllEnvs())

  const directives = (): Record<string, string[]> => {
    vi.stubEnv('NODE_ENV', env)
    const csp =
      proxy(new NextRequest('https://app.example.test/home')).headers.get(
        'content-security-policy'
      ) ?? ''
    return Object.fromEntries(
      csp.split(';').map((directive) => {
        const [name, ...sources] = directive.trim().split(/\s+/)
        return [name, sources]
      })
    )
  }

  it('loads images only from our own hosts', () => {
    expect(directives()['img-src']).toEqual([
      "'self'",
      'data:',
      'blob:',
      'https://assets.robosystems.ai',
      'https://public.robosystems.ai',
    ])
  })

  it('names no host that nothing in the app uses', () => {
    const policy = JSON.stringify(directives())
    expect(policy).not.toMatch(
      /google|gstatic|unsplash|github(usercontent)?\.com/
    )
  })

  it('keeps the hosts the app does use', () => {
    const policy = directives()
    expect(policy['script-src']).toContain('https://challenges.cloudflare.com')
    expect(policy['script-src']).toContain(
      'https://static.cloudflareinsights.com'
    )
    expect(policy['connect-src']).toContain('https://cloudflareinsights.com')
    expect(policy['frame-src']).toContain('https://challenges.cloudflare.com')
    expect(policy['frame-src']).toContain('https://www.youtube.com')
    expect(policy['media-src']).toContain('https://assets.robosystems.ai')
  })
})
