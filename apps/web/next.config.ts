import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs';

const nextConfig: NextConfig = {
  transpilePackages: ['@language-drill/api-client', '@language-drill/shared'],
  // PostHog reverse proxy (EU Cloud). Keeps ingestion first-party so ad-blockers
  // don't break it and no third-party host is contacted directly.
  skipTrailingSlashRedirect: true,
  // `/try/conjugation` was the original public drill path. The surface also
  // covers noun and adjective declension, so it was renamed to `/try/forms`;
  // the old path is kept permanently redirected in case anything already links
  // to it.
  async redirects() {
    return [
      { source: '/try/conjugation', destination: '/try/forms', permanent: true },
      // The A2 comparatives page kept the B1 address it had before its point was
      // re-leveled (2026-07-06). Its row now carries the slug its key implies;
      // the old URL is indexed, so it moves rather than 404s.
      {
        source: '/spanish/grammar/b1-comparatives-superlatives',
        destination: '/spanish/grammar/a2-comparatives-superlatives',
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      { source: '/ingest/static/:path*', destination: 'https://eu-assets.i.posthog.com/static/:path*' },
      { source: '/ingest/:path*', destination: 'https://eu.i.posthog.com/:path*' },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  widenClientFileUpload: true,
  sourcemaps: { deleteSourcemapsAfterUpload: true },
  release: { name: process.env.VERCEL_GIT_COMMIT_SHA },
  // Tree-shakes Sentry's own debug logging out of the bundle. Next 16 builds
  // with Turbopack by default, where Sentry does not apply build-time
  // instrumentation, so this currently no-ops — it is kept so the intent
  // survives a `--webpack` build.
  webpack: { treeshake: { removeDebugLogging: true } },
  // Route Sentry envelopes (errors + replay) through a same-origin tunnel so
  // ad-blockers can't drop them. Runs as a Vercel function.
  //
  // A FIXED path, not `true`. `true` generates a random route per build, which
  // `proxy.ts` cannot exclude from its matcher — so Clerk's `auth.protect()`
  // ran on it and 404'd every envelope from a signed-out visitor
  // (protect-rewrite), i.e. no browser errors from any public page ever
  // reached Sentry. Search Console showed it too: Googlebot's page renders
  // fired these random paths and ~11% of all crawl requests were 404s on
  // them. Sentry's own docs prescribe a fixed path + matcher exclusion when
  // middleware blocks session-less requests. `/monitoring` is excluded in
  // `proxy.ts`'s matcher and disallowed in `app/robots.ts` — keep all three
  // in step.
  tunnelRoute: '/monitoring',
});
