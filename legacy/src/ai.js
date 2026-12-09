// Narrative-only AI layer (Claude or Gemini). It can explain recorded results; it cannot change numbers or state.
const Anthropic = require('@anthropic-ai/sdk');
const { SYSTEM_PROMPT, aiPrompt } = require('./reports');

function keyFor(settings, provider) {
  if (provider === 'gemini') return process.env.GEMINI_API_KEY || settings.geminiKey || '';
  return process.env.ANTHROPIC_API_KEY || settings.claudeKey || '';
}

async function generateWithClaude(settings, user) {
  const client = new Anthropic({ apiKey: keyFor(settings, 'claude'), timeout: 120000 });
  const response = await client.beta.messages.create({
    model: settings.claudeModel || 'claude-opus-5-5',
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium' },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: user }],
  });
  if (response.stop_reason === 'refusal') throw new Error('Claude declined to write this report. Use the template draft instead.');
  const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  if (!text) throw new Error('Claude returned an empty report.');
  return { text, model: response.model };
}

async function generateWithGemini(settings, user) {
  const model = settings.geminiModel || 'gemini-2.5-flash';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': keyFor(settings, 'gemini') },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { maxOutputTokens: 8000 },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Gemini error ${res.status}: ${(body.error && body.error.message) || 'request failed'}`);
  const cand = (body.candidates || [])[0];
  const text = cand && cand.content && (cand.content.parts || []).map(p => p.text || '').join('\n').trim();
  if (!text) throw new Error(`Gemini returned no text${cand && cand.finishReason ? ` (${cand.finishReason})` : ''}.`);
  return { text, model };
}

async function generateNarrative(settings, provider, team, round) {
  const p = provider || settings.aiProvider || 'claude';
  if (!keyFor(settings, p)) throw new Error(`No ${p === 'gemini' ? 'Gemini' : 'Claude'} API key set. Add it in Settings.`);
  const user = aiPrompt(team, round);
  const out = p === 'gemini' ? await generateWithGemini(settings, user) : await generateWithClaude(settings, user);
  return { ...out, provider: p };
}

async function testConnection(settings, provider) {
  const p = provider || settings.aiProvider;
  if (!keyFor(settings, p)) throw new Error('No API key set.');
  const user = 'Reply with the single word OK.';
  if (p === 'gemini') return generateWithGemini(settings, user);
  return generateWithClaude(settings, user);
}

module.exports = { generateNarrative, testConnection, keyFor };
