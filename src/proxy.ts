import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

/**
 * The origin of a URL this deployment is configured with, so a deployment
 * pointed at its own API or storage (staging, a fork, a self-hosted image) is
 * not refused by `connect-src`. Returns '' when unset or not an http(s) URL —
 * the Docker image's unreplaced placeholder included.
 */
function configuredOrigin(raw: string | undefined): string {
  if (!raw) return ''
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.origin
      : ''
  } catch {
    return ''
  }
}

export function proxy(request: NextRequest) {
  const response = NextResponse.next()
  const isDevelopment = process.env.NODE_ENV === 'development'

  // CloudFront CDN serving the research portal's catalog, briefs, images,
  // video, and audio (produced by the content pipeline). The research
  // pages fetch these client-side, so the host is needed in connect-src too.
  const RESEARCH_ASSETS = 'https://assets.robosystems.ai'

  // Public bucket hosting the SEC repository's externalized fact bodies
  // (large XBRL text blocks stored as `fact_<hash>.html`/`.txt`). The report
  // viewer's ExternalTextBlock fetches these client-side, so the host is needed
  // in connect-src (the fetch) and img-src (images embedded in the fetched HTML).
  const SEC_FILING_ASSETS = 'https://public.robosystems.ai'

  // A stored document's file is read straight from the presigned link the API
  // returns for the user-data bucket, which comes back in either the global or
  // the us-east-1 regional S3 host form. roboledger-app's proxy.ts carries the
  // same constant for its uploads.
  const S3_DOCUMENT_HOSTS =
    'https://*.s3.amazonaws.com https://*.s3.us-east-1.amazonaws.com'

  const API_ORIGIN = configuredOrigin(
    process.env.NEXT_PUBLIC_ROBOSYSTEMS_API_URL
  )

  // Where presigned document links point when storage is not AWS S3 (the
  // development stack's S3 server, a self-host's own).
  const STORAGE_ORIGIN = configuredOrigin(
    process.env.NEXT_PUBLIC_S3_ENDPOINT_URL
  )

  // Comprehensive CSP configuration for modern web apps
  const cspDirectives = [
    "default-src 'self'",

    // Script sources - Allow Next.js, Cloudflare, analytics, and common CDNs
    isDevelopment
      ? "script-src 'self' 'unsafe-eval' 'unsafe-inline' 'wasm-unsafe-eval' " +
        'https://challenges.cloudflare.com https://static.cloudflareinsights.com ' +
        'https://www.googletagmanager.com https://www.google-analytics.com ' +
        'https://tagmanager.google.com https://analytics.google.com'
      : "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' " +
        'https://challenges.cloudflare.com https://static.cloudflareinsights.com ' +
        'https://www.googletagmanager.com https://www.google-analytics.com ' +
        'https://tagmanager.google.com https://analytics.google.com',

    // Style sources - Allow unsafe-inline for Next.js Image component and other inline styles
    "style-src 'self' 'unsafe-inline' " +
      'https://fonts.googleapis.com ' +
      'https://challenges.cloudflare.com ' +
      'https://tagmanager.google.com',

    // Image sources - Allow common image hosts and data URIs
    "img-src 'self' data: blob: " +
      'https://images.unsplash.com ' +
      'https://github.com https://avatars.githubusercontent.com ' +
      'https://raw.githubusercontent.com ' +
      'https://www.google-analytics.com https://www.googletagmanager.com ' +
      'https://ssl.gstatic.com https://www.gstatic.com ' +
      RESEARCH_ASSETS +
      ' ' +
      SEC_FILING_ASSETS,

    // Font sources - Allow Google Fonts and common CDNs
    "font-src 'self' data: " + 'https://fonts.gstatic.com',

    // Connection sources - APIs, WebSockets, analytics, and development
    isDevelopment
      ? "connect-src 'self' http://localhost:* ws://localhost:* wss://localhost:* " +
        'https://api.robosystems.ai https://staging.api.robosystems.ai ' +
        'https://cloudflareinsights.com https://static.cloudflareinsights.com ' +
        'https://www.google-analytics.com https://analytics.google.com ' +
        'https://region1.google-analytics.com https://www.googletagmanager.com ' +
        'https://tagmanager.google.com wss://ws-us3.pusher.com https://sockjs-us3.pusher.com ' +
        RESEARCH_ASSETS +
        ' ' +
        SEC_FILING_ASSETS +
        ` ${S3_DOCUMENT_HOSTS}` +
        (API_ORIGIN ? ` ${API_ORIGIN}` : '') +
        (STORAGE_ORIGIN ? ` ${STORAGE_ORIGIN}` : '')
      : "connect-src 'self' " +
        'https://api.robosystems.ai https://staging.api.robosystems.ai ' +
        'https://cloudflareinsights.com https://static.cloudflareinsights.com ' +
        'https://www.google-analytics.com https://analytics.google.com ' +
        'https://region1.google-analytics.com https://www.googletagmanager.com ' +
        'https://tagmanager.google.com wss://ws-us3.pusher.com https://sockjs-us3.pusher.com ' +
        RESEARCH_ASSETS +
        ' ' +
        SEC_FILING_ASSETS +
        ` ${S3_DOCUMENT_HOSTS}` +
        (API_ORIGIN ? ` ${API_ORIGIN}` : '') +
        (STORAGE_ORIGIN ? ` ${STORAGE_ORIGIN}` : ''),

    // Frame sources - Allow Cloudflare CAPTCHA and common embeds
    "frame-src 'self' " +
      'https://challenges.cloudflare.com https://www.youtube.com https://player.vimeo.com ' +
      'https://www.google.com https://docs.google.com',

    // Media sources - Allow video and audio from common hosts
    "media-src 'self' data: blob: " + RESEARCH_ASSETS,

    // Object sources - Restrict to self for security
    "object-src 'none'",

    // Worker sources - Allow blob URLs for web workers
    "worker-src 'self' blob:",

    // Manifest source - PWA manifests from self
    "manifest-src 'self'",

    // Security directives
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",

    // Skip trusted types - incompatible with many third-party scripts
    // Trusted Types disabled for compatibility with Cloudflare, analytics, etc.
  ]

  // Only add upgrade-insecure-requests in production
  if (!isDevelopment) {
    cspDirectives.push('upgrade-insecure-requests')
  }

  const csp = cspDirectives.join('; ')

  // Security headers (enhanced per security review)
  response.headers.set('Content-Security-Policy', csp)
  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  // Set to 0 (not the legacy '1; mode=block'): the deprecated XSS auditor can
  // itself introduce vulnerabilities in older browsers. CSP is the real defense.
  response.headers.set('X-XSS-Protection', '0')

  // Add Cross-Origin-Opener-Policy for enhanced isolation
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  // Note: COEP header removed as it blocks external assets without CORP headers

  // HSTS for production
  if (process.env.NODE_ENV === 'production') {
    response.headers.set(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains; preload'
    )
  }

  // Permissions Policy
  response.headers.set(
    'Permissions-Policy',
    'geolocation=(), camera=(), microphone=(), payment=()'
  )

  return response
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - api routes
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (images, icons, etc.)
     */
    '/((?!api|_next/static|_next/image|favicon.ico|images|icons).*)',
  ],
}
