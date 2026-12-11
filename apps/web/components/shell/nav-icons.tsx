const SHARED_PROPS = {
  width: 16,
  height: 16,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  xmlns: 'http://www.w3.org/2000/svg',
};

export function TodayIcon() {
  return (
    <svg {...SHARED_PROPS} aria-hidden="true">
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1.5v1.5" />
      <path d="M8 13v1.5" />
      <path d="M1.5 8h1.5" />
      <path d="M13 8h1.5" />
      <path d="M3.4 3.4l1 1" />
      <path d="M11.6 11.6l1 1" />
      <path d="M3.4 12.6l1-1" />
      <path d="M11.6 4.4l1-1" />
    </svg>
  );
}

export function DrillIcon() {
  return (
    <svg {...SHARED_PROPS} aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" />
      <path d="M6.5 5.5l4 2.5-4 2.5z" />
    </svg>
  );
}

export function ReadIcon() {
  return (
    <svg {...SHARED_PROPS} aria-hidden="true">
      <path d="M2 3.5h4.5a1.5 1.5 0 0 1 1.5 1.5v8a1 1 0 0 0-1-1H2z" />
      <path d="M14 3.5H9.5A1.5 1.5 0 0 0 8 5v8a1 1 0 0 1 1-1h5z" />
    </svg>
  );
}

export function ReviewIcon() {
  // Stacked cards (flashcards) — matches the "review" label.
  return (
    <svg {...SHARED_PROPS} aria-hidden="true">
      <rect x="4" y="5.5" width="9" height="7" rx="1.3" />
      <path d="M3 8.5V4.2A1.2 1.2 0 0 1 4.2 3h7.3" />
    </svg>
  );
}

export function ProgressIcon() {
  return (
    <svg {...SHARED_PROPS} aria-hidden="true">
      <path d="M3 13V9" />
      <path d="M8 13V6" />
      <path d="M13 13V3" />
      <path d="M2 14h12" />
    </svg>
  );
}

// A 2×2 grid / catalog glyph for the theory library — deliberately distinct
// from the open-book ReadIcon so "theory" and "read" read differently in the
// nav.
export function TheoryIcon() {
  return (
    <svg {...SHARED_PROPS} aria-hidden="true">
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </svg>
  );
}

export function TalkIcon() {
  // Speech bubble — matches the "talk" label.
  return (
    <svg {...SHARED_PROPS} aria-hidden="true">
      <path d="M2.5 3.5h11a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H8l-3 2.5v-2.5H2.5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z" />
    </svg>
  );
}

export function PhrasesIcon() {
  // Opening quotation marks — "phrases" as things people say, distinct from
  // the talk speech bubble.
  return (
    <svg {...SHARED_PROPS} aria-hidden="true">
      <path d="M3 11.5c1.6 0 2.5-1 2.5-2.5V8H3V4.5h3.5V9c0 2.6-1.5 4-3.5 4" />
      <path d="M9.5 11.5c1.6 0 2.5-1 2.5-2.5V8H9.5V4.5H13V9c0 2.6-1.5 4-3.5 4" />
    </svg>
  );
}
