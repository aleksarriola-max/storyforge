import { eventWeight } from '../lib/contribution.js';

// A real SVG line chart of cumulative human-contribution % across the
// actual chronological event sequence -- not a decorative sparkline, every
// point is computed from real per-event weights.
export default function TrendLine({ events, width = 400, height = 100 }) {
  if (!events || events.length === 0) return null;

  let cumulativeHuman = 0;
  let cumulativeTotal = 0;
  const points = events.map((e, i) => {
    const weight = eventWeight(e);
    cumulativeTotal += weight;
    if (e.actorType === 'human') cumulativeHuman += weight;
    const pct = cumulativeTotal > 0 ? (cumulativeHuman / cumulativeTotal) * 100 : 0;
    const x = events.length > 1 ? (i / (events.length - 1)) * width : width / 2;
    const y = height - (pct / 100) * (height - 8) - 4;
    return { x, y, pct };
  });

  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  return (
    <svg data-testid="trend-line" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <path d={pathD} fill="none" stroke="#818cf8" strokeWidth="2" />
      {points.map((p, i) => (
        <circle
          key={events[i].id ?? i}
          data-testid="trend-line-point"
          cx={p.x}
          cy={p.y}
          r="3.5"
          fill="#818cf8"
        >
          <title>{`Event ${i + 1}: ${p.pct.toFixed(0)}% cumulative human`}</title>
        </circle>
      ))}
    </svg>
  );
}
