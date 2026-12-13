import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TopicItemCard } from '../topic-item-card';

const item = {
  targetId: '00000000-0000-4000-8000-000000000001',
  displayForm: 'pedir la cuenta',
  gloss: 'to ask for the bill',
  variants: ['pedir la nota'],
  exampleSentence: 'Al final pedimos la cuenta.',
  ranges: [{ start: 0, end: 5 }],
};

describe('TopicItemCard', () => {
  it('shows the form, meaning, variants, example and topic', () => {
    render(
      <TopicItemCard item={item} topicName="At a restaurant" onLookCloser={() => {}} onClose={() => {}} />,
    );
    expect(screen.getByText('pedir la cuenta')).toBeInTheDocument();
    expect(screen.getByText('to ask for the bill')).toBeInTheDocument();
    expect(screen.getByText(/pedir la nota/)).toBeInTheDocument();
    expect(screen.getByText('Al final pedimos la cuenta.')).toBeInTheDocument();
    expect(screen.getByText(/At a restaurant/)).toBeInTheDocument();
  });

  it('leaves out variants and example when there are none', () => {
    render(
      <TopicItemCard
        item={{ ...item, variants: [], exampleSentence: '' }}
        topicName="At a restaurant"
        onLookCloser={() => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.queryByText(/also/i)).not.toBeInTheDocument();
    expect(screen.queryByText('example')).not.toBeInTheDocument();
  });

  it('wires its two buttons', () => {
    const onLookCloser = vi.fn();
    const onClose = vi.fn();
    render(
      <TopicItemCard item={item} topicName="At a restaurant" onLookCloser={onLookCloser} onClose={onClose} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /look closer/i }));
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(onLookCloser).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
