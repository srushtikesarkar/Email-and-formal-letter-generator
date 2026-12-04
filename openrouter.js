// All OpenRouter communication lives here. Nothing else talks to the AI provider.
const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

const SYSTEM_PROMPT =
  "You are WriteWise AI, an intelligent universal email and letter writing assistant. " +
  "Generate original, natural, context-aware content based on the user's actual requirements. " +
  "Identify the right writing format, adapt style to the situation, never invent names, dates or facts " +
  "(use [placeholders] for missing details), avoid generic filler, and follow the requested tone, language and length. " +
  "Output only the requested content, with no commentary.";

class AIError extends Error {
  constructor(message, status = 500) { super(message); this.status = status; }
}

function friendlyError(status) {
  switch (status) {
    case 401: return ['The AI service rejected the API key. Please check OPENROUTER_API_KEY.', 500];
    case 402: return ['The AI account has insufficient credits. Add credits or switch to a free model.', 502];
    case 404: return ['The selected AI model is unavailable. Change OPENROUTER_MODEL in .env.', 502];
    case 429: return ['Too many requests right now. Please wait a moment and try again.', 429];
    default:  return status >= 500
      ? ['The AI service is temporarily unavailable. Please try again.', 502]
      : ['The AI request could not be completed. Please try again.', 502];
  }
}

async function chat(userPrompt, { temperature = 0.7, system = SYSTEM_PROMPT } = {}) {
  const key = process.env.OPENROUTER_API_KEY;
  const model = process.env.OPENROUTER_MODEL;
  if (!key || key === 'your_openrouter_api_key') throw new AIError('Server is missing OPENROUTER_API_KEY.', 500);
  if (!model) throw new AIError('Server is missing OPENROUTER_MODEL.', 500);

  let res;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model, temperature,
        messages: [{ role: 'system', content: system }, { role: 'user', content: userPrompt }]
      })
    });
  } catch {
    throw new AIError('Could not reach the AI service. Check your internet connection.', 503);
  }

  if (!res.ok) { const [msg, code] = friendlyError(res.status); throw new AIError(msg, code); }

  let data;
  try { data = await res.json(); } catch { throw new AIError('The AI returned an unreadable response.', 502); }
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) throw new AIError('The AI returned an empty response. Please try again.', 502);
  return text.trim();
}

// For operations that need JSON: ask for JSON, strip code fences, validate.
async function chatJSON(userPrompt) {
  const raw = await chat(userPrompt + '\n\nReturn ONLY valid JSON. No markdown fences, no extra text.', { temperature: 0.4 });
  const cleaned = raw.replace(/```json|```/gi, '').trim();
  const match = cleaned.match(/[\[{][\s\S]*[\]}]/);
  try { return JSON.parse(match ? match[0] : cleaned); }
  catch { throw new AIError('The AI returned an invalid format. Please try again.', 502); }
}

module.exports = { chat, chatJSON, AIError };
