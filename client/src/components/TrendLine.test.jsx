import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import TrendLine from './TrendLine.jsx';

describe('TrendLine', () => {
  it('renders nothing when there are no events', () => {
    const { container } = render(<TrendLine events={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders one point per real event, in chronological order', () => {
    render(<TrendLine events={[
      { id: 'e1', actorType: 'human', metadata: { contentLength: 100 } },
      { id: 'e2', actorType: 'ai', metadata: { contentLength: 100 } },
      { id: 'e3', actorType: 'human', metadata: { contentLength: 100 } },
    ]} />);
    expect(screen.getAllByTestId('trend-line-point')).toHaveLength(3);
  });

  it('computes cumulative human percentage correctly across the sequence', () => {
    // Event 1: human, weight 100 -> 100% cumulative human.
    // Event 2: ai, weight 100 -> 50% cumulative human (100 human / 200 total).
    render(<TrendLine events={[
      { id: 'e1', actorType: 'human', metadata: { contentLength: 100 } },
      { id: 'e2', actorType: 'ai', metadata: { contentLength: 100 } },
    ]} />);
    const points = screen.getAllByTestId('trend-line-point');
    expect(points[0].querySelector('title').textContent).toMatch(/100% cumulative human/);
    expect(points[1].querySelector('title').textContent).toMatch(/50% cumulative human/);
  });
});
