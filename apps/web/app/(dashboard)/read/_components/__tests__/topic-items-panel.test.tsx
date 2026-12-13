import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { ReadingTopic, ReadingTopicItem } from '@language-drill/shared';
import { TopicItemsPanel } from '../topic-items-panel';

const item = (displayForm: string, gloss: string, start: number): ReadingTopicItem => ({
  targetId: '00000000-0000-4000-8000-000000000001',
  displayForm,
  gloss,
  variants: [],
  exampleSentence: '',
  ranges: [{ start, end: start + 2 }],
});
const topic: ReadingTopic = {
  umbrellaKey: 'es-b1-phrases-restaurant',
  name: 'At a restaurant',
  kind: 'phrases',
  items: [item('estar incluido', 'to be included', 40), item('pedir la cuenta', 'to ask for the bill', 5)],
};

describe('TopicItemsPanel', () => {
  it('lists the meanings in text order, without giving away the items', () => {
    render(<TopicItemsPanel topic={topic} activeItem={null} onPick={() => {}} />);
    expect(screen.getByText('IN THIS TEXT (2)')).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'to ask for the bill',
      'to be included',
    ]);
    expect(screen.queryByText(/pedir la cuenta/)).not.toBeInTheDocument();
  });

  it('reports the picked item by its place in the topic and marks the active one', () => {
    const onPick = vi.fn();
    render(<TopicItemsPanel topic={topic} activeItem={0} onPick={onPick} />);
    fireEvent.click(screen.getByRole('button', { name: 'to ask for the bill' }));
    expect(onPick).toHaveBeenCalledWith(1);
    expect(screen.getByRole('button', { name: 'to be included' })).toHaveAttribute('aria-pressed', 'true');
  });

  it.each([
    ['phrases', '/phrases/es-b1-phrases-restaurant'],
    ['vocab', '/vocab/es-b1-phrases-restaurant'],
  ] as const)('links a %s topic to its page', (kind, href) => {
    render(<TopicItemsPanel topic={{ ...topic, kind }} activeItem={null} onPick={() => {}} />);
    expect(screen.getByRole('link', { name: /open “At a restaurant”/ })).toHaveAttribute('href', href);
  });
});
