import { emptyFields } from '../public/js/matching.js';
import { LlmError } from './llm.js';

const oneOf = (value, list, fallback) => (list.includes(value) ? value : fallback);
const bool = (value) => (typeof value === 'boolean' ? value : null);
const int = (value, min, max) => (Number.isInteger(value) && value >= min && value <= max ? value : null);

/** Keep only well-formed values from the model. Anything doubtful becomes unknown. */
export function sanitizeFields(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new LlmError('not an object', 'bad_json');
  const out = emptyFields();
  out.language_mix = oneOf(raw.language_mix, ['hi', 'en', 'hinglish'], null);
  out.gender = oneOf(raw.gender, ['female', 'male'], 'unknown');
  out.age = int(raw.age, 10, 110);
  out.marital_status = oneOf(raw.marital_status, ['married', 'widowed', 'separated', 'single'], 'unknown');
  if (Array.isArray(raw.children)) {
    out.children = raw.children.slice(0, 12).map((c) => ({
      relation: oneOf(c?.relation, ['daughter', 'son'], 'unknown'),
      age: int(c?.age, 0, 60),
      in_school: bool(c?.in_school),
      class: int(c?.class, 1, 12),
    }));
  }
  out.pregnant = bool(raw.pregnant);
  out.has_ration_card = bool(raw.has_ration_card);
  out.bpl = bool(raw.bpl);
  out.state = typeof raw.state === 'string' && raw.state.trim() ? raw.state.trim().slice(0, 60) : null;
  out.notes = typeof raw.notes === 'string' ? raw.notes.slice(0, 300) : '';
  for (const [key, value] of Object.entries(raw.confidence ?? {})) {
    if (typeof value === 'number' && value >= 0 && value <= 1 && key in out) out.confidence[key] = value;
  }
  return out;
}
