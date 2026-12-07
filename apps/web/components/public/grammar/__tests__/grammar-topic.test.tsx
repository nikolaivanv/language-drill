import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { track } from '../../../../lib/analytics/track';
import { PracticeRail } from '../practice-rail';
import {
  TopicPager,
  GrammarTopic,
  SubjectTopicList,
  pagerNeighbours,
  type PagerNeighbour,
} from '../grammar-topic';
import { TopicBreadcrumbs } from '../topic-breadcrumbs';
import { fetchPublicTopic, fetchPublicTopicList } from '../../../../lib/public-theory';

vi.mock('../../../../lib/analytics/track', () => ({ track: vi.fn() }));

vi.mock('../../../../lib/public-theory', () => ({
  fetchPublicTopic: vi.fn(),
  fetchPublicTopicList: vi.fn(),
}));

// LegalLinks (pulled in via AppFooter) reads the ConsentProvider context,
// which isn't mounted in this test — same stub `drill-landing.test.tsx` uses.
vi.mock('../../../legal/legal-links', () => ({
  LegalLinks: () => <div data-testid="legal-links" />,
}));

const TOPIC_FIXTURE = {
  topic: {
    id: 'es-a2-ser-vs-estar',
    title: 'Ser vs estar',
    subtitle: 'Two verbs for one English verb.',
    cefr: 'A2',
    sections: [{ id: 'short', title: 'The short version', body: <p>Ser is essence.</p> }],
  },
  envelope: {
    related: { buildsOn: [], leadsTo: [], siblings: [] },
    hasConjugationDrill: false,
    quickCheck: [],
  },
  readingMinutes: 1,
  metaDescription: 'Ser is essence.',
};

// `a2-ser-vs-estar` (the fixture topic) shares the `pairs` subject with two
// others, one at an easier level; `a2-preterite` is a different subject and
// must never appear in the subject list or the pager.
const TOPIC_LIST = [
  { id: 'a2-por-para', title: 'Por vs para', cefr: 'A2', subtitle: 'x', category: 'pairs', order: 5, hasConjugationDrill: false },
  { id: 'a2-ser-vs-estar', title: 'Ser vs estar', cefr: 'A2', subtitle: 'x', category: 'pairs', order: 2, hasConjugationDrill: false },
  { id: 'a1-hay-estar', title: 'Hay vs estar', cefr: 'A1', subtitle: 'x', category: 'pairs', order: 9, hasConjugationDrill: false },
  { id: 'a2-preterite', title: 'Preterite', cefr: 'A2', subtitle: 'x', category: 'tenses', order: 1, hasConjugationDrill: false },
];

describe('PracticeRail', () => {
  it('offers the drill aimed at this point when one exists', () => {
    render(
      <PracticeRail
        lang="ES"
        cefr="A2"
        grammarPointKey="es-a2-preterite"
        hasConjugationDrill
      />,
    );
    expect(screen.getByRole('link', { name: /start drilling/i })).toHaveAttribute(
      'href', '/try/forms?lang=ES&level=A2&point=es-a2-preterite',
    );
  });

  it('offers only sign-up when the point has no public drill', () => {
    // True of 274 of 312 topics. Showing a drill card here would be a promise
    // the pool cannot keep.
    render(
      <PracticeRail
        lang="ES"
        cefr="A2"
        grammarPointKey="es-a2-noun-gender"
        hasConjugationDrill={false}
      />,
    );
    expect(screen.queryByRole('link', { name: /start drilling/i })).toBeNull();
    expect(screen.getByRole('link', { name: /sign up/i })).toBeInTheDocument();
  });

  it('tracks a click on the rail sign-up with the topic it came from', async () => {
    render(
      <PracticeRail lang="ES" cefr="A2" grammarPointKey="es-a2-x" hasConjugationDrill={false} />,
    );
    await userEvent.click(screen.getByRole('link', { name: /sign up free/i }));
    expect(track).toHaveBeenCalledWith('signup_cta_clicked', {
      surface: 'grammar_rail',
      language: 'ES',
      cefr: 'A2',
      grammarPoint: 'es-a2-x',
    });
  });

  it('never offers a coached session, which does not exist yet', () => {
    render(
      <PracticeRail lang="ES" cefr="A2" grammarPointKey="es-a2-x" hasConjugationDrill />,
    );
    expect(screen.queryByText(/coached/i)).toBeNull();
  });
});

describe('TopicPager', () => {
  const prev: PagerNeighbour = { id: 'a1-hay-estar', title: 'Hay vs estar', cefr: 'A1' };
  const next: PagerNeighbour = { id: 'a2-por-para', title: 'Por vs para', cefr: 'A2' };

  it('links both neighbours', () => {
    render(<TopicPager lang="ES" previous={prev} next={next} />);
    expect(screen.getByRole('link', { name: /Hay vs estar/ })).toHaveAttribute(
      'href', '/spanish/grammar/a1-hay-estar',
    );
    expect(screen.getByRole('link', { name: /Por vs para/ })).toHaveAttribute(
      'href', '/spanish/grammar/a2-por-para',
    );
  });

  it('renders one arm at the edge of a subject', () => {
    render(<TopicPager lang="ES" previous={null} next={next} />);
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('renders nothing when a subject has a single topic', () => {
    const { container } = render(<TopicPager lang="ES" previous={null} next={null} />);
    expect(container.querySelector('nav')).toBeNull();
  });
});

describe('pagerNeighbours', () => {
  // Walks the SUBJECT in hub order (easiest level first), not the CEFR level.
  it('steps through the subject in hub order, skipping other subjects', () => {
    const { previous, next } = pagerNeighbours(TOPIC_LIST, {
      id: 'a2-ser-vs-estar',
      category: 'pairs',
    });
    expect(previous?.id).toBe('a1-hay-estar');
    expect(next?.id).toBe('a2-por-para');
  });
});

describe('TopicBreadcrumbs', () => {
  it('emits a BreadcrumbList with the site name first and the topic last', () => {
    render(
      <TopicBreadcrumbs lang="ES" subject={{ id: 'pairs', label: 'Confusable pairs' }} title="Ser vs estar" />,
    );
    const script = document.querySelector('script[type="application/ld+json"]');
    const data = JSON.parse(script!.textContent!);
    expect(data['@type']).toBe('BreadcrumbList');
    expect(data.itemListElement).toHaveLength(3);
    expect(data.itemListElement[0].name).toBe('LangDrill');
    expect(data.itemListElement[2].name).toBe('Ser vs estar');
    expect(data.itemListElement[1].item).toContain('/spanish/grammar');
  });

  it('links the hub and the subject section', () => {
    render(
      <TopicBreadcrumbs lang="ES" subject={{ id: 'pairs', label: 'Confusable pairs' }} title="Ser vs estar" />,
    );
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/spanish/grammar',
      '/spanish/grammar#pairs',
    ]);
  });

  it('skips the subject crumb when the subject is unknown', () => {
    render(<TopicBreadcrumbs lang="ES" subject={null} title="Ser vs estar" />);
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(nav).getAllByRole('link')).toHaveLength(1);
  });
});

describe('GrammarTopic', () => {
  // The subject crumb, subject list and pager all come from the hub LIST
  // fetch; the article itself comes from a separate fetch with its own
  // (unchanged) throw policy. A list-endpoint outage must degrade to none of
  // the three, never take out the page.

  it('renders the subject crumb, subject list and pager when the list fetch succeeds', async () => {
    vi.mocked(fetchPublicTopic).mockResolvedValue(TOPIC_FIXTURE);
    vi.mocked(fetchPublicTopicList).mockResolvedValue(TOPIC_LIST);

    render(await GrammarTopic({ lang: 'ES', topicId: 'a2-ser-vs-estar' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Ser vs estar' })).toBeInTheDocument();
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByRole('link', { name: 'Confusable pairs' })).toHaveAttribute(
      'href', '/spanish/grammar#pairs',
    );
    const pager = screen.getByRole('navigation', { name: /previous and next topic/i });
    expect(within(pager).getByRole('link', { name: /Hay vs estar/ })).toBeInTheDocument();
    const subject = screen.getByRole('navigation', { name: /more spanish grammar: confusable pairs/i });
    expect(within(subject).queryByRole('link', { name: /Preterite/ })).toBeNull();
  });

  it('degrades to no subject crumb, list or pager (and still renders the article) when the list fetch fails', async () => {
    vi.mocked(fetchPublicTopic).mockResolvedValue(TOPIC_FIXTURE);
    vi.mocked(fetchPublicTopicList).mockRejectedValue(new Error('POOL_UNAVAILABLE'));

    render(await GrammarTopic({ lang: 'ES', topicId: 'a2-ser-vs-estar' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Ser vs estar' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: /previous and next topic/i })).toBeNull();
    expect(screen.queryByRole('navigation', { name: /more spanish grammar/i })).toBeNull();
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getAllByRole('link')).toHaveLength(1);
  });
});

describe('SubjectTopicList', () => {
  it('links every other topic in the subject, in hub order, plus the whole library', () => {
    render(
      <SubjectTopicList
        lang="ES"
        subject={{ id: 'pairs', label: 'Confusable pairs' }}
        currentId="a2-ser-vs-estar"
        topics={TOPIC_LIST}
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'More Spanish grammar: confusable pairs' });
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/spanish/grammar',
      '/spanish/grammar/a1-hay-estar',
      '/spanish/grammar/a2-por-para',
    ]);
  });

  it('renders nothing when the topic is alone in its subject', () => {
    const { container } = render(
      <SubjectTopicList
        lang="ES"
        subject={{ id: 'tenses', label: 'Verb tenses' }}
        currentId="a2-preterite"
        topics={TOPIC_LIST}
      />,
    );
    expect(container.querySelector('nav')).toBeNull();
  });

  it('renders conjugated examples on a Turkish topic with a conjugation section', async () => {
    vi.mocked(fetchPublicTopic).mockResolvedValue(TOPIC_FIXTURE);
    vi.mocked(fetchPublicTopicList).mockResolvedValue(TOPIC_LIST);
    render(await GrammarTopic({ lang: 'TR', topicId: 'a2-aorist' }));
    const nav = screen.getByRole('navigation', { name: 'Conjugated examples' });
    const hrefs = within(nav).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const h of hrefs) expect(h).toMatch(/^\/turkish\/verbs\/.+#aorist$/);
  });

  it('renders no conjugated examples for ES or a TR topic without a section', async () => {
    vi.mocked(fetchPublicTopic).mockResolvedValue(TOPIC_FIXTURE);
    vi.mocked(fetchPublicTopicList).mockResolvedValue(TOPIC_LIST);
    render(await GrammarTopic({ lang: 'ES', topicId: 'a2-aorist' }));
    expect(screen.queryByRole('navigation', { name: 'Conjugated examples' })).toBeNull();
    render(await GrammarTopic({ lang: 'TR', topicId: 'a2-ser-vs-estar' }));
    expect(screen.queryByRole('navigation', { name: 'Conjugated examples' })).toBeNull();
  });
});
