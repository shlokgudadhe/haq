// Checks and diffs for scheme data. Anything doubtful is rejected: a missing
// update is safer than a wrong rule.

export const DOC_ICONS = {
  aadhaar: 'aadhaar.svg', child_aadhaar: 'aadhaar.svg', death_certificate: 'death_certificate.svg', ration_card: 'ration_card.svg',
  bpl_card: 'ration_card.svg', bank_passbook: 'bank_passbook.svg', photo: 'photo.svg', age_proof: 'age_proof.svg',
  mcp_card: 'health_card.svg', mobile: 'mobile.svg', school_certificate: 'school_certificate.svg', address_proof: 'address.svg', other: 'other.svg',
};

const MARITAL = ['married', 'widowed', 'separated', 'single'];
const isText = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 400;
const isAmount = (v) => Number.isInteger(v) && v >= 0 && v <= 10_000_000;
const isAge = (v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 120);

/** List of problems with one scheme entry; empty when it is usable. */
export function problems(s) {
  const out = [];
  const need = (ok, name) => ok || out.push(name);
  for (const key of ['id', 'name_en', 'name_hi', 'benefit_en', 'benefit_hi', 'condition_en', 'condition_hi', 'where_to_apply_en', 'where_to_apply_hi']) need(isText(s[key]), key);
  need(isAmount(s.yearly_value_inr), 'yearly_value_inr');
  need(isAmount(s.one_time_value_inr), 'one_time_value_inr');
  need(s.fee_inr === null || isAmount(s.fee_inr), 'fee_inr');
  const e = s.eligibility ?? {};
  need(e.gender === null || ['female', 'male'].includes(e.gender), 'eligibility.gender');
  need(e.marital_status === null || (Array.isArray(e.marital_status) && e.marital_status.length && e.marital_status.every((m) => MARITAL.includes(m))), 'eligibility.marital_status');
  need(isAge(e.age_min), 'eligibility.age_min');
  need(isAge(e.age_max), 'eligibility.age_max');
  need(e.age_min == null || e.age_max == null || e.age_min <= e.age_max, 'eligibility.age range');
  need(typeof e.requires_bpl === 'boolean', 'eligibility.requires_bpl');
  need(typeof e.requires_ration_card === 'boolean', 'eligibility.requires_ration_card');
  need(e.pregnant === null || typeof e.pregnant === 'boolean', 'eligibility.pregnant');
  const c = e.child_condition;
  need(c === null || (c && ['daughter', 'son', null].includes(c.relation ?? null) && typeof c.in_school === 'boolean'), 'eligibility.child_condition');
  need(Array.isArray(s.documents) && s.documents.length > 0 && s.documents.every((d) => isText(d.id) && isText(d.name_en) && isText(d.name_hi) && isText(d.icon)), 'documents');
  need(/^https:\/\//.test(s.source_url ?? ''), 'source_url');
  need(/^\d{4}-\d{2}-\d{2}$/.test(s.last_checked ?? ''), 'last_checked');
  need(typeof s.is_demo_data === 'boolean', 'is_demo_data');
  return out;
}

/**
 * Combine the model's reading with the current entry. Identity, icons and
 * money-adding behaviour stay under human control.
 */
export function buildEntry(current, extracted, today) {
  const keys = ['benefit_en', 'benefit_hi', 'condition_en', 'condition_hi', 'yearly_value_inr', 'one_time_value_inr', 'fee_inr', 'where_to_apply_en', 'where_to_apply_hi'];
  const entry = { ...current };
  for (const key of keys) entry[key] = extracted?.[key] === undefined ? null : extracted[key];
  const e = extracted?.eligibility ?? {};
  entry.eligibility = {
    gender: e.gender ?? null,
    marital_status: e.marital_status ?? null,
    age_min: e.age_min ?? null,
    age_max: e.age_max ?? null,
    requires_bpl: e.requires_bpl,
    requires_ration_card: e.requires_ration_card,
    child_condition: e.child_condition ?? null,
    pregnant: e.pregnant ?? null,
  };
  entry.documents = (Array.isArray(extracted?.documents) ? extracted.documents : []).map((d) => {
    const id = DOC_ICONS[d?.id] ? d.id : 'other';
    return { id: id === 'other' ? `other_${String(d?.name_en ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30)}` : id, name_en: d?.name_en, name_hi: d?.name_hi, icon: DOC_ICONS[id] };
  });
  entry.last_checked = today;
  // Merging the pull request is the human check that makes this real data.
  entry.is_demo_data = false;
  const bad = problems(entry);
  if (bad.length) throw Object.assign(new Error(`invalid: ${bad.join(', ')}`), { code: 'bad_json' });
  return entry;
}

function flatten(value, prefix = '', out = {}) {
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) flatten(child, prefix ? `${prefix}.${key}` : key, out);
    if (!Object.keys(value).length) out[prefix] = Array.isArray(value) ? '[]' : '{}';
  } else out[prefix] = value;
  return out;
}

/** Readable changes such as "eligibility.age_min: 40 → 18". */
export function diff(before, after) {
  const a = flatten(before);
  const b = flatten(after);
  const show = (v) => (v === undefined ? '(none)' : JSON.stringify(v));
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((key) => key !== 'last_checked' && a[key] !== b[key])
    .map((key) => `${key}: ${show(a[key])} → ${show(b[key])}`);
}
