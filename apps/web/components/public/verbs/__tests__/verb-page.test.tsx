import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import {
  TR_SECTIONS,
  TR_VERBS,
  conjugate,
  findTrVerb,
  practicePointFor,
  type TrVerbEntry,
} from '@language-drill/shared';
import { notFound } from 'next/navigation';
import { samePatternVerbs, VerbPage } from '../verb-page';
import { ConjugationTable } from '../conjugation-table';
import TurkishVerbPage, {
  dynamicParams,
  generateMetadata,
  generateStaticParams,
} from '../../../../app/turkish/verbs/[verb]/page';
import { grammarTopicHref, publicLevelFor, tryFormsHref } from '../../../../lib/public-paths';

// LegalLinks (pulled in via AppFooter) reads the ConsentProvider context,
// which isn't mounted in this test — same stub `grammar-topic.test.tsx` uses.
vi.mock('../../../legal/legal-links', () => ({
  LegalLinks: () => <div data-testid="legal-links" />,
}));

// `publicLevelFor` passes through to the real implementation unless a test
// overrides it, so one test can prove a level the public drill does not offer
// suppresses the Practice link.
vi.mock('../../../../lib/public-paths', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../lib/public-paths')>();
  return { ...actual, publicLevelFor: vi.fn(actual.publicLevelFor) };
});

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

function verb(slug: string): TrVerbEntry {
  const v = findTrVerb(slug);
  if (!v) throw new Error(`fixture verb ${slug} missing`);
  return v;
}

function sectionEl(container: HTMLElement, id: string): HTMLElement {
  const el = container.querySelector<HTMLElement>(`section#${id}`);
  if (!el) throw new Error(`section #${id} not rendered`);
  return el;
}

describe('VerbPage', () => {
  it('answers the query with the forms themselves', () => {
    render(<VerbPage verb={verb('gitmek')} />);
    expect(screen.getByRole('heading', { level: 1, name: /gitmek/ })).toBeInTheDocument();
    expect(screen.getAllByText('gidiyorum').length).toBeGreaterThan(0);
    expect(screen.getAllByText('gittin mi').length).toBeGreaterThan(0);
    expect(screen.getAllByText('gidemem').length).toBeGreaterThan(0);
  });

  it('renders one anchored section per TR_SECTIONS entry, in order', () => {
    const { container } = render(<VerbPage verb={verb('gitmek')} />);
    const ids = Array.from(container.querySelectorAll('section[id]')).map((s) => s.id);
    expect(ids).toEqual(TR_SECTIONS.map((s) => s.id));
  });

  it('shows only the imperative persons it teaches, with no question columns', () => {
    const { container } = render(<VerbPage verb={verb('gitmek')} />);
    const imperative = sectionEl(container, 'imperative');
    const rows = within(imperative).getAllByRole('row');
    // header + 2sg + 2pl
    expect(rows).toHaveLength(3);
    expect(within(imperative).queryByRole('rowheader', { name: /^ben/ })).toBeNull();
    expect(within(imperative).queryByRole('columnheader', { name: /question/i })).toBeNull();
    expect(within(imperative).getByText('git')).toBeInTheDocument();
  });

  it('shows question columns on sections that teach questions', () => {
    const { container } = render(<VerbPage verb={verb('gitmek')} />);
    const past = sectionEl(container, 'past');
    expect(within(past).getAllByRole('row')).toHaveLength(7);
    expect(within(past).getByRole('columnheader', { name: /^question$/i })).toBeInTheDocument();
    expect(within(past).getByRole('columnheader', { name: /negative question/i })).toBeInTheDocument();
  });

  it('links Practice exactly where a drill exists, aimed at that point', () => {
    const { container } = render(<VerbPage verb={verb('gitmek')} />);
    for (const s of TR_SECTIONS) {
      const el = sectionEl(container, s.id);
      const practice = within(el).queryByRole('link', { name: /practice/i });
      const key = practicePointFor(s.id);
      if (key) {
        expect(practice, s.id).toHaveAttribute('href', tryFormsHref('TR', s.cefr, key));
      } else {
        expect(practice, s.id).toBeNull();
      }
    }
    for (const id of ['imperative', 'reported-past', 'optative', 'ability', 'necessity']) {
      expect(within(sectionEl(container, id)).queryByRole('link', { name: /practice/i })).toBeNull();
    }
  });

  it('links every section to its grammar topic', () => {
    const { container } = render(<VerbPage verb={verb('gitmek')} />);
    for (const s of TR_SECTIONS) {
      const link = within(sectionEl(container, s.id)).getByRole('link', { name: /how it works/i });
      expect(link).toHaveAttribute('href', grammarTopicHref('TR', s.topicSlug));
    }
  });

  it('renders a BreadcrumbList trail through the verb index', () => {
    const { container } = render(<VerbPage verb={verb('gitmek')} />);
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByRole('link', { name: 'Turkish verbs' })).toHaveAttribute(
      'href',
      '/turkish/verbs',
    );
    const ld = container.querySelector('script[type="application/ld+json"]');
    const json = JSON.parse(ld?.textContent ?? '{}');
    expect(json['@type']).toBe('BreadcrumbList');
    expect(json.itemListElement.at(-1).name).toBe('gitmek');
  });

  it('omits the Practice link when the public drill does not offer the level', () => {
    vi.mocked(publicLevelFor).mockReturnValue(null);
    try {
      render(<VerbPage verb={verb('gitmek')} />);
      expect(screen.queryByRole('link', { name: /practice/i })).toBeNull();
    } finally {
      vi.mocked(publicLevelFor).mockReset();
    }
  });

  it('lists up to four other verbs of the same pattern', () => {
    const v = verb('gitmek');
    render(<VerbPage verb={v} />);
    const nav = screen.getByRole('navigation', { name: /^more /i });
    const links = within(nav).getAllByRole('link').filter((a) =>
      a.getAttribute('href')?.startsWith('/turkish/verbs/'),
    );
    const expected = samePatternVerbs(v);
    expect(expected.length).toBe(4);
    expect(expected.every((o) => o.pattern === v.pattern)).toBe(true);
    expect(links.map((a) => a.textContent)).toEqual(expected.map((o) => expect.stringContaining(o.infinitive)));
    expect(links.some((a) => a.textContent?.includes('gitmek'))).toBe(false);
  });
});

describe('samePatternVerbs', () => {
  it('is the next verbs of the pattern after this one, wrapping, never itself', () => {
    for (const v of TR_VERBS) {
      const group = TR_VERBS.filter((o) => o.pattern === v.pattern);
      const i = group.indexOf(v);
      const expected = Array.from({ length: Math.min(4, group.length - 1) }, (_, k) =>
        group[(i + 1 + k) % group.length],
      );
      expect(samePatternVerbs(v).map((o) => o.slug), v.slug).toEqual(expected.map((o) => o.slug));
    }
  });

  it('links every verb whose pattern has another member from some other verb page', () => {
    const linked = new Set(TR_VERBS.flatMap((v) => samePatternVerbs(v).map((o) => o.slug)));
    const orphans = TR_VERBS.filter(
      (v) => TR_VERBS.some((o) => o.pattern === v.pattern && o.slug !== v.slug) && !linked.has(v.slug),
    );
    expect(orphans.map((v) => v.slug)).toEqual([]);
  });
});

describe('ConjugationTable', () => {
  it('renders an unpublished cell as a labelled dash, never the engine form', () => {
    const yemek = verb('yemek');
    const imperative = TR_SECTIONS.find((s) => s.id === 'imperative')!;
    render(<ConjugationTable verb={yemek} section={imperative} />);
    // The engine's output for the withheld cell must not reach the page.
    const withheld = conjugate(yemek, 'imperative', '2pl', 'pos', false);
    expect(screen.queryByText(withheld)).toBeNull();
    const row = screen.getByRole('rowheader', { name: /^siz/ }).closest('tr')!;
    expect(within(row).getByText('—')).toBeInTheDocument();
    expect(within(row).getByText('not shown')).toBeInTheDocument();
    // The rest of the row still renders.
    expect(within(row).getByText(conjugate(yemek, 'imperative', '2pl', 'neg', false))).toBeInTheDocument();
  });
});

describe('verb page route', () => {
  it('is fully static: one param per verb, nothing else', () => {
    expect(dynamicParams).toBe(false);
    const params = generateStaticParams();
    expect(params).toHaveLength(TR_VERBS.length);
    expect(params).toContainEqual({ verb: 'gitmek' });
  });

  it('resolves both raw and percent-encoded slugs', async () => {
    for (const p of ['görmek', 'g%C3%B6rmek']) {
      const { unmount } = render(await TurkishVerbPage({ params: Promise.resolve({ verb: p }) }));
      expect(screen.getByRole('heading', { level: 1, name: /görmek/ })).toBeInTheDocument();
      unmount();
    }
  });

  it('404s an unknown verb', async () => {
    await expect(TurkishVerbPage({ params: Promise.resolve({ verb: 'nope' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
    expect(notFound).toHaveBeenCalled();
  });

  it('builds metadata with the canonical verb path and key forms', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ verb: 'gitmek' }) });
    expect(meta.title).toBe('gitmek conjugation — core Turkish tenses');
    expect(meta.alternates?.canonical).toBe('/turkish/verbs/gitmek');
    expect(meta.description).toContain('to go');
    expect(meta.description).toContain(`${TR_SECTIONS.length} core Turkish tenses and moods`);
    expect(meta.description).not.toMatch(/every Turkish tense/);
    for (const form of ['gidiyorum', 'gittim', 'gideceğim']) {
      expect(meta.description).toContain(form);
    }
  });
});
