const IAM_TOKEN_URL = 'https://iam.cloud.ibm.com/identity/token';

async function generateBriefMocked(roughIdea, context = {}) {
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

function buildBriefPrompt(roughIdea, medium, client) {
  return (
    `You are a creative director. Write a structured creative brief for a ${medium} campaign ` +
    `for client "${client}", based on this rough idea: "${roughIdea}".\n\n` +
    'Respond with ONLY a single JSON object (no markdown fences, no prose before or after) with ' +
    'exactly these fields: title (string), audience (string), medium (string), tone (string), ' +
    'emotionalTarget (string), constraints (array of strings), deliverables (array of strings), ' +
    'originality_notes (string), risk_flags (array of strings).'
  );
}

// Real IBM watsonx.ai Granite call. Takes explicit config (not process.env)
// so it's directly testable without mutating global state. Two real network
// calls: exchange the API key for a short-lived IAM bearer token, then call
// the Granite chat completion endpoint with that token.
export async function generateBriefReal(roughIdea, context = {}, config) {
  const { apiKey, projectId, baseUrl, modelId } = config;
  const medium = context.medium || 'Brand Campaign';
  const client = context.client || 'Unnamed Client';
  const temperature = 0.6;

  const iamRes = await fetch(IAM_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ibm:params:oauth:grant-type:apikey&apikey=${apiKey}`,
  });
  if (!iamRes.ok) {
    throw new Error(`IAM token exchange failed (${iamRes.status})`);
  }
  const { access_token: accessToken } = await iamRes.json();

  const chatRes = await fetch(`${baseUrl}/ml/v1/text/chat?version=2024-05-31`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model_id: modelId,
      project_id: projectId,
      messages: [{ role: 'user', content: buildBriefPrompt(roughIdea, medium, client) }],
      temperature,
      max_tokens: 800,
    }),
  });
  if (!chatRes.ok) {
    throw new Error(`watsonx chat completion failed (${chatRes.status})`);
  }
  const chatJson = await chatRes.json();
  const rawContent = chatJson.choices?.[0]?.message?.content ?? '';

  let parsed;
  try {
    // Granite sometimes wraps JSON in markdown fences despite instructions;
    // strip them before parsing.
    const cleaned = rawContent.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Failed to parse the model response as JSON');
  }

  return {
    title: parsed.title,
    audience: parsed.audience,
    medium: parsed.medium,
    tone: parsed.tone,
    emotionalTarget: parsed.emotionalTarget,
    constraints: parsed.constraints ?? [],
    deliverables: parsed.deliverables ?? [],
    originality_notes: parsed.originality_notes,
    risk_flags: parsed.risk_flags ?? [],
    _meta: {
      model: modelId,
      temperature,
      tokens: chatJson.usage?.total_tokens ?? null,
      mocked: false,
    },
  };
}

export async function generateBrief(roughIdea, context = {}) {
  if (!roughIdea || !roughIdea.trim()) {
    throw new Error('roughIdea is required');
  }

  const apiKey = process.env.WATSONX_API_KEY;
  const projectId = process.env.WATSONX_PROJECT_ID;
  const baseUrl = process.env.WATSONX_URL;
  const modelId = process.env.WATSONX_MODEL_ID || 'ibm/granite-13b-instruct-v2';

  if (apiKey && projectId && baseUrl) {
    return generateBriefReal(roughIdea, context, { apiKey, projectId, baseUrl, modelId });
  }
  return generateBriefMocked(roughIdea, context);
}
