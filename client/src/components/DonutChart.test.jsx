import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import DonutChart from './DonutChart.jsx';

describe('DonutChart', () => {
  it('renders the real percentage as the center label', () => {
    render(<DonutChart humanPct={72} />);
    expect(screen.getByText('72%')).toBeInTheDocument();
  });

  it('sizes the human arc proportionally to humanPct via strokeDasharray', () => {
    render(<DonutChart humanPct={50} size={100} strokeWidth={10} />);
    const arc = screen.getByTestId('donut-chart-human-arc');
    const radius = (100 - 10) / 2;
    const circumference = 2 * Math.PI * radius;
    const [humanDash] = arc.getAttribute('stroke-dasharray').split(' ').map(Number);
    // 50% of the circle -- allow floating point slack.
    expect(humanDash).toBeCloseTo(circumference / 2, 1);
  });

  it('clamps out-of-range values instead of producing invalid geometry', () => {
    render(<DonutChart humanPct={150} />);
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('renders 0% correctly, not NaN', () => {
    render(<DonutChart humanPct={0} />);
    expect(screen.getByText('0%')).toBeInTheDocument();
  });
});
