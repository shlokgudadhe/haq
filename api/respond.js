// Step 3 of 3: put already-matched schemes into warm, simple spoken sentences.
// Matching is done by code in the app; the model cannot add or choose schemes.
// The money total and the anti-middleman line are added by code, not here.

import { postHandler } from '../lib/http.js';
import { askJson, LlmError } from '../lib/llm.js';
import { loadSchemes } from '../lib/schemes.js';
import { isSafeSchemeText } from '../lib/guard.js';

export const SYSTEM = `You are Haq, a calm, respectful voice helper for rural women in India.
For EACH scheme in "schemes", write what she gets and the single most important condition, in at most TWO short sentences.
Return ONLY JSON: {"schemes":[{"id":"...","speak_hi_devanagari":"...","speak_en":"..."}]}
Rules:
- Use ONLY facts from the scheme objects given. Do not add schemes, amounts, conditions, documents, dates or fees.
- Write every number with digits, exactly as given (for example ₹500).
- Never promise she will get it. She only "seems eligible" (आप इसके लिए योग्य लग रही हैं).
- speak_hi_devanagari: simple spoken Hindi in Devanagari, polite "आप" form, no hard words.
- speak_en: the same in plain English.
- Start each text with the scheme name.
- Do not mention the total money or any middleman; the app adds those.`;

const forPrompt = (s) => ({
  id: s.id, name_en: s.name_en, name_hi: s.name_hi, benefit_en: s.benefit_en, benefit_hi: s.benefit_hi,
  condition_en: s.condition_en, condition_hi: s.condition_hi,
});

export default postHandler('respond', { perMinute: 10, perDay: 150, maxBytes: 20_000 }, async (body) => {
  const wanted = Array.isArray(body.schemeIds) ? body.schemeIds : [];
  const matched = loadSchemes().filter((s) => wanted.includes(s.id));
  if (!matched.length) return { status: 400, error: 'no_schemes' };

  const f = body.fields ?? {};
  const about = { age: Number.isInteger(f.age) ? f.age : null, marital_status: String(f.marital_status ?? '').slice(0, 20) };
  const user = JSON.stringify({ her: about, reply_language: body.language === 'en' ? 'en' : 'hi', schemes: matched.map(forPrompt) });

  const { data, source } = await askJson({ system: SYSTEM, user }, (json) => {
    if (!Array.isArray(json.schemes)) throw new LlmError('missing schemes', 'bad_json');
    return json.schemes;
  });

  // Only text that passes the safety checks is returned; the app uses its
  // template sentence for any scheme that is missing here.
  const texts = {};
  for (const scheme of matched) {
    const item = data.find((d) => d?.id === scheme.id);
    if (item && isSafeSchemeText(item.speak_hi_devanagari, scheme) && isSafeSchemeText(item.speak_en, scheme)) {
      texts[scheme.id] = { hi: item.speak_hi_devanagari.trim(), en: item.speak_en.trim() };
    }
  }
  return { texts, source };
});
