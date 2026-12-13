import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReadTopicButton } from './read-topic-button';

describe('ReadTopicButton', () => {
  it('links to the composer with the topic encoded', () => {
    render(<ReadTopicButton umbrellaKey="es b1&x" />);
    expect(screen.getByRole('link', { name: 'Read a text with these' })).toHaveAttribute(
      'href',
      '/read?topic=es%20b1%26x',
    );
  });
});
