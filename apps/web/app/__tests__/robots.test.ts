import { describe, it, expect } from 'vitest';
import robots from '../robots';

describe('robots', () => {
  const rules = robots().rules;
  const disallow = (Array.isArray(rules) ? rules[0] : rules).disallow;

  // The Sentry tunnel (`tunnelRoute` in next.config.ts) is telemetry, not
  // content: Googlebot's renderer POSTs through it, and before the path was
  // fixed those requests were ~11% of the site's crawl budget.
  it('keeps crawlers off the Sentry tunnel', () => {
    expect(disallow).toContain('/monitoring');
  });

  it('does not block the public grammar or drill surfaces', () => {
    for (const path of ['/spanish', '/german', '/turkish', '/try']) {
      expect(disallow).not.toContain(path);
    }
  });
});
