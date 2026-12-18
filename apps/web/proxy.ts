import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';

export const isPublicRoute = createRouteMatcher([
  '/', // public marketing landing page (signed-in users are bounced to /home)
  '/why-not-chatgpt', // standalone marketing comparison page
  '/academic-rigour', // standalone marketing deep-dive on how the material is made
  // Public, unauthenticated drill surface — no signup required. `:path*`
  // matches on path-segment boundaries (unlike the deprecated `(.*)` used by
  // the entries above, which also matches siblings — `/try(.*)` would make
  // `/trybeta` public too).
  '/spanish', // per-language landing pages: public entry points + SEO
  '/spanish/:path*', // …and everything under them (/spanish/grammar/<topic>)
  '/german',
  '/german/:path*',
  '/turkish',
  '/turkish/:path*',
  '/try',
  '/try/:path*',
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/invite(.*)',
  '/api/webhooks(.*)',
  '/privacy',
  '/terms',
  '/cookies',
  // Crawler-facing metadata routes. `config.matcher` below excludes static
  // file extensions (.png, .svg, .webmanifest, …) but NOT `.xml` or `.txt`,
  // so without these two entries Clerk's middleware runs on them, neither
  // matches any pattern above, and `auth.protect()` 307s them to sign-in.
  // Observed in production: `curl https://www.langdrill.app/sitemap.xml`
  // redirected to `/sign-in` with `x-clerk-auth-reason: protect-rewrite` —
  // this is not theoretical, robots.txt and sitemap.xml were both
  // unreachable by Googlebot. See `apps/web/app/sitemap.ts` / `robots.ts`.
  '/sitemap.xml',
  '/robots.txt',
  // The shared-link card from `app/opengraph-image.tsx`. It has no file
  // extension in its URL, so the static-file exclusion in `config.matcher`
  // does not cover it, and a link-preview fetcher has no session.
  '/opengraph-image',
]);

export default clerkMiddleware(async (auth, req) => {
  if (!isPublicRoute(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals, the PostHog reverse proxy, and static files
    // unless found in search params. `ingest` must be skipped: the
    // `/ingest/*` rewrite in next.config.ts runs AFTER middleware, so without
    // this Clerk's `auth.protect()` 404'd every analytics request from a
    // signed-out visitor (x-clerk-auth-reason: protect-rewrite) — the script
    // loaded (`.js` is excluded below) but no event ever reached PostHog.
    // Skipped rather than listed in `isPublicRoute` because Clerk has no
    // business running on analytics traffic at all. `monitoring` (the Sentry
    // tunnel, `tunnelRoute` in next.config.ts) is skipped for the same reason
    // and failed the same way: a signed-out visitor's error envelopes 404'd.
    //
    // The public content pages are skipped for cost: middleware runs before
    // the CDN cache, so Clerk was spending CPU on every crawler hit to a page
    // that has no signed-in variant (half of all Vercel CPU, Dec 2026). Server
    // code under these paths must not call `auth()` — it throws without
    // middleware. They stay in `isPublicRoute` too, so dropping one here fails
    // safe. `/` is not skipped: it redirects signed-in visitors to /home.
    '/((?!_next|ingest/|(?:monitoring|spanish|german|turkish|try|why-not-chatgpt|academic-rigour|privacy|terms|cookies|opengraph-image|sitemap[.]xml|robots[.]txt)(?:/|$|\\?)|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // Always run for API routes
    '/(api|trpc)(.*)',
  ],
};
