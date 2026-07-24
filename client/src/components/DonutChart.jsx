// A real SVG donut chart -- no charting library, just an SVG circle with a
// computed strokeDasharray. Renders the exact same humanPct already shown
// as text elsewhere on the page; this is a visualization of real data, not
// a decorative placeholder.
export default function DonutChart({ humanPct, size = 128, strokeWidth = 16 }) {
  const clamped = Math.max(0, Math.min(100, humanPct));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const humanDash = (clamped / 100) * circumference;

  return (
    <svg data-testid="donut-chart" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="#374151"
        strokeWidth={strokeWidth}
      />
      <circle
        data-testid="donut-chart-human-arc"
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="#818cf8"
        strokeWidth={strokeWidth}
        strokeDasharray={`${humanDash} ${circumference - humanDash}`}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text
        x="50%"
        y="50%"
        textAnchor="middle"
        dominantBaseline="central"
        fill="#f3f4f6"
        style={{ fontSize: size * 0.18, fontWeight: 800 }}
      >
        {clamped}%
      </text>
    </svg>
  );
}
