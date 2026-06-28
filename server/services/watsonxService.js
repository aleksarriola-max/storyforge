export async function generateBrief(roughIdea, context = {}) {
  if (!roughIdea || !roughIdea.trim()) {
    throw new Error('roughIdea is required');
  }

  const medium = context.medium || 'Brand Campaign';
  const client = context.client || 'Unnamed Client';

  return {
    title: `${client} — Creative Brief`,
    audience: 'Derived from rough idea (mocked Granite inference)',
    medium,
    tone: 'Honest, grounded, confident',
    emotionalTarget: 'Earned trust',
    constraints: ['Avoid generic category tropes', 'No unverified claims'],
    deliverables: [`${medium} hero asset`, 'Supporting copy deck'],
    originality_notes: `Generated from: "${roughIdea.slice(0, 80)}"`,
    risk_flags: [],
    _meta: {
      model: 'ibm/granite-13b-instruct-v2',
      temperature: 0.6,
      tokens: Math.min(800, roughIdea.length * 4 + 200),
      mocked: true,
    },
  };
}
