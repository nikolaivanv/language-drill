'use client';

import * as React from 'react';

// Scroll margins for a revealed result card, so it never comes to rest under
// the phone chrome: the 52px top bar above, the tab bar + drill action bar
// (~69px) below. Each side adds a 12px gap.
export const REVEAL_SCROLL_MARGIN =
  'scroll-my-s-6 mobile:scroll-mt-[64px] mobile:scroll-mb-[calc(var(--mobile-tab-bar-h)+81px)]';

/**
 * Scrolls the element into view when it mounts. `block: 'nearest'` moves the
 * page as little as possible: nothing when the card is already visible, bottom
 * edge when it fits, top edge when it is taller than the viewport.
 */
export function useRevealOnMount<T extends HTMLElement>(): React.RefObject<T | null> {
  const ref = React.useRef<T | null>(null);
  React.useEffect(() => {
    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Optional call: jsdom does not implement scrollIntoView.
    ref.current?.scrollIntoView?.({
      block: 'nearest',
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  }, []);
  return ref;
}
