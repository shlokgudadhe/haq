// LLM access: Gemini first, Groq as fallback. Model names come from env vars so
// a retired model can be swapped without changing code.

const DEFAULTS = {
  GEMINI_MODEL: 'gemini-3.5-flash-lite',
  GROQ_LLM_MODEL: 'openai/gpt-oss-120b',
  GROQ_VISION_MODEL: 'qwen/qwen3.8-27b',
  GROQ_STT_MODEL: 'whisper-large-v3-turbo',
};

export const env = (name) => process.env[name] || DEFAULTS[name];

const TIMEOUT_MS = 12_000;

export class LlmError extends Error {
  constructor(message, code = 'llm_failed') {
    super(message);
    this.code = code;
    this.status = code === 'not_configured' ? 503 : 502;
  }
}

/** Parse JSON even if the model wrapped it in a code fence or extra words. */
export function parseJson(text) {
  const raw = String(text ?? '');
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new LlmError('no JSON in reply', 'bad_json');
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new LlmError('invalid JSON in reply', 'bad_json');
  }
}

async function gemini(model, { system, user, image }, fetcher) {
  const parts = [{ text: user }];
  if (image) parts.push({ inlineData: { mimeType: image.mime, data: image.data } });
  const res = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new LlmError(`gemini ${model} HTTP ${res.status}`);
  const data = await res.json();
  return (data.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('');
}

async function groq(model, { system, user, image }, fetcher) {
  const content = image
    ? [{ type: 'text', text: user }, { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.data}` } }]
    : user;
  const body = {
    model,
    messages: [{ role: 'system', content: system }, { role: 'user', content }],
    response_format: { type: 'json_object' },
    max_completion_tokens: 3000,
    temperature: 0.2,
  };
  if (model.startsWith('openai/gpt-oss')) body.reasoning_effort = 'low';
  if (model.startsWith('qwen/')) body.reasoning_effort = 'none';
  const res = await fetcher('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new LlmError(`groq ${model} HTTP ${res.status}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content ?? '';
}

function providers(hasImage) {
  const list = [];
  if (process.env.GEMINI_API_KEY) {
    // GEMINI_MODEL may list more than one, comma-separated, tried in order.
    for (const model of env('GEMINI_MODEL').split(',').map((m) => m.trim()).filter(Boolean)) {
      list.push({ name: 'gemini', model, call: gemini });
    }
  }
  if (process.env.GROQ_API_KEY) {
    const model = env(hasImage ? 'GROQ_VISION_MODEL' : 'GROQ_LLM_MODEL');
    list.push({ name: 'groq', model, call: groq });
  }
  return list;
}

/**
 * Ask each provider in turn until one returns JSON that passes `check`.
 * `check(json)` returns the cleaned value or throws.
 */
export async function askJson(request, check = (x) => x, fetcher = fetch) {
  const list = providers(Boolean(request.image));
  if (!list.length) throw new LlmError('no LLM API key set', 'not_configured');
  const errors = [];
  for (const provider of list) {
    // One retry per provider, only for a malformed answer.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await provider.call(provider.model, request, fetcher);
        return { data: check(parseJson(text)), source: `${provider.name}:${provider.model}` };
      } catch (err) {
        errors.push(`${provider.name}:${provider.model} ${err.message}`);
        if (err.code !== 'bad_json') break;
      }
    }
  }
  throw new LlmError(errors.join(' | '));
}
