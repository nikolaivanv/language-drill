import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { GrammarIndexBody } from '../grammar-index';
import type { PublicTopicSummary } from '@language-drill/api-client';

const topic = (over: Partial<PublicTopicSummary>): PublicTopicSummary => ({
  id: 'a2-preterite',
  title: 'Preterite',
  cefr: 'A2',
  subtitle: 'Finished events.',
  category: 'tenses',
  order: 3,
  hasConjugationDrill: false,
  ...over,
});

describe('GrammarIndexBody', () => {
  it('links every topic and marks only the ones with a drill', () => {
    render(
      <GrammarIndexBody
        lang="ES"
        topics={[
          topic({ id: 'a2-preterite', title: 'Preterite', hasConjugationDrill: true }),
          topic({ id: 'a1-noun-gender', title: 'Noun gender', cefr: 'A1', hasConjugationDrill: false }),
        ]}
      />,
    );
    expect(screen.getByRole('link', { name: /Preterite/ })).toHaveAttribute(
      'href',
      '/spanish/grammar/a2-preterite',
    );
    expect(screen.getByRole('link', { name: /Noun gender/ })).toHaveAttribute(
      'href',
      '/spanish/grammar/a1-noun-gender',
    );
    // The pill is the honest signal: only 38 of 312 topics have a public drill,
    // so it belongs here rather than as a promise on every topic page.
    const drillMarkers = screen.getAllByText(/conjugation drill/i);
    expect(drillMarkers).toHaveLength(1);
  });

  it('renders each topic subtitle, so the list is readable content not just links', () => {
    render(<GrammarIndexBody lang="ES" topics={[topic({ subtitle: 'Finished events.' })]} />);
    expect(screen.getByText('Finished events.')).toBeInTheDocument();
  });

  it('groups by subject, with a jump link and count per subject, and tags each row with its level', () => {
    render(
      <GrammarIndexBody
        lang="ES"
        topics={[
          topic({ id: 'a', title: 'Imperfect', category: 'tenses' }),
          topic({ id: 'b', title: 'Preterite', category: 'tenses', cefr: 'B1' }),
          topic({ id: 'c', title: 'Pero vs sino', category: 'connectors' }),
        ]}
      />,
    );
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Verb tenses',
      'Linking words',
    ]);
    const jump = screen.getByRole('navigation', { name: 'Subjects' });
    expect(within(jump).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '#tenses',
      '#connectors',
    ]);
    expect(screen.getByText('2 topics')).toBeInTheDocument();
    expect(screen.getByText('1 topic')).toBeInTheDocument();
    expect(document.getElementById('tenses')).not.toBeNull();
    expect(screen.getByRole('link', { name: /Preterite/ })).toHaveTextContent('B1');
  });
});
