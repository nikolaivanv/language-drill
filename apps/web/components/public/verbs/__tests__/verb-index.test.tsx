import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { TR_SECTIONS, TR_VERBS } from '@language-drill/shared';
import { grammarIndexHref, verbHref } from '../../../../lib/public-paths';
import { VerbIndex } from '../verb-index';
import { metadata } from '../../../../app/turkish/verbs/page';
import { TopicVerbExamples } from '../topic-verb-examples';

vi.mock('../../../legal/legal-links', () => ({
  LegalLinks: () => <div data-testid="legal-links" />,
}));

describe('VerbIndex', () => {
  it('lists every verb once, linked to its page, under a pattern heading', () => {
    render(<VerbIndex />);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    for (const v of TR_VERBS) {
      const link = screen.getByRole('link', { name: new RegExp(`^${v.infinitive}`) });
      expect(link).toHaveAttribute('href', verbHref('TR', v.slug));
    }
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(1);
  });

  it('renders a breadcrumb back to the Turkish grammar hub, with BreadcrumbList JSON-LD', () => {
    const { container } = render(<VerbIndex />);
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByRole('link', { name: 'Turkish grammar' })).toHaveAttribute(
      'href',
      grammarIndexHref('TR'),
    );
    const ld = container.querySelector('script[type="application/ld+json"]');
    const json = JSON.parse(ld?.textContent ?? '{}');
    expect(json['@type']).toBe('BreadcrumbList');
    expect(json.itemListElement.map((i: { name: string }) => i.name).slice(1)).toEqual([
      'Turkish grammar',
      'Turkish verbs',
    ]);
  });

  it('claims only the tenses the pages actually show', () => {
    render(<VerbIndex />);
    const n = `${TR_SECTIONS.length} core tenses and moods`;
    expect(screen.getByText(new RegExp(n))).toBeInTheDocument();
    expect(screen.queryByText(/every tense/)).toBeNull();
    expect(String(metadata.title)).not.toMatch(/every tense/);
    expect(metadata.description).toContain(n);
    expect(metadata.description).not.toMatch(/every tense/);
  });
});

describe('TopicVerbExamples', () => {
  it('links conjugated examples to the section anchor', () => {
    render(<TopicVerbExamples topicSlug="a2-aorist" />);
    expect(screen.getByText(/Conjugated examples/)).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links.length).toBeGreaterThan(0);
    for (const l of links) {
      expect(l.getAttribute('href')).toMatch(/^\/turkish\/verbs\/.+#aorist$/);
    }
  });

  it('renders nothing for a topic without a section', () => {
    const { container } = render(<TopicVerbExamples topicSlug="a2-ser-vs-estar" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('anchors the shared ability/necessity topic at the ability section', () => {
    render(<TopicVerbExamples topicSlug="a2-ability-necessity" />);
    const links = screen.getAllByRole('link');
    expect(links.length).toBeGreaterThan(0);
    for (const l of links) expect(l.getAttribute('href')).toMatch(/#ability$/);
  });
});
