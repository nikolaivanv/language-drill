import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DrillPhraseTopic } from '../drill-phrase-topic';

describe('DrillPhraseTopic', () => {
  it('renders nothing when the topic is not drillable', () => {
    const { container } = render(<DrillPhraseTopic umbrellaKey="es-b1-x" drillable={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('links to a targeted translation drill, encoding the key', () => {
    render(<DrillPhraseTopic umbrellaKey="es b1/x" drillable />);
    expect(screen.getByRole('link', { name: /drill this topic/i })).toHaveAttribute(
      'href',
      '/drill?start=quick&grammarPoint=es%20b1%2Fx&exerciseType=translation',
    );
  });
});
