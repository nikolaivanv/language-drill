import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TR_VERBS } from '@language-drill/shared';
import { verbHref } from '../../../../lib/public-paths';
import { VerbIndex } from '../verb-index';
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
