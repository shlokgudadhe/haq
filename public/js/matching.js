// Eligibility matching. Plain code only: the LLM never decides who is eligible.
// Every fact used here comes from schemes.json.

export const EMPTY_FIELDS = Object.freeze({
  language_mix: null,
  gender: 'unknown',
  age: null,
  marital_status: 'unknown',
  children: null, // null = we don't know; [] = she has none
  pregnant: null,
  has_ration_card: null,
  bpl: null,
  state: null,
  notes: '',
  confidence: {},
});

export function emptyFields() {
  return { ...EMPTY_FIELDS, confidence: {} };
}

// Check one child against a child condition: 'yes' | 'no' | 'unknown'.
function childStatus(child, cond) {
  if (cond.relation && child.relation !== 'unknown' && child.relation !== cond.relation) return 'no';
  const cls = child.class ?? null;
  if (cond.in_school) {
    if (child.in_school === false) return 'no';
  }
  if (cls !== null) {
    if (cond.class_min != null && cls < cond.class_min) return 'no';
    if (cond.class_max != null && cls > cond.class_max) return 'no';
  } else if (child.age != null) {
    // No class given: rule out children who are clearly outside school age.
    if (cond.class_max != null && child.age > cond.class_max + 8) return 'no';
    if (cond.class_min != null && child.age < cond.class_min + 3) return 'no';
  }
  if (cond.relation && child.relation === 'unknown') return 'unknown';
  if (cond.in_school && child.in_school !== true && cls === null) return 'unknown';
  return 'yes';
}

/**
 * Evaluate one scheme against what we know about her.
 * A null field that a rule needs makes the result "unknown" (ask a follow-up),
 * never a mismatch.
 */
export function evaluateScheme(scheme, fields) {
  const rule = scheme.eligibility || {};
  const missing = new Set();
  const failed = [];
  let matchedChildren = 0;

  if (scheme.state && fields.state && scheme.state.toLowerCase() !== String(fields.state).toLowerCase()) {
    failed.push('state');
  } else if (scheme.state && !fields.state) {
    missing.add('state');
  }

  if (rule.gender) {
    if (!fields.gender || fields.gender === 'unknown') missing.add('gender');
    else if (fields.gender !== rule.gender) failed.push('gender');
  }

  if (rule.marital_status?.length) {
    if (!fields.marital_status || fields.marital_status === 'unknown') missing.add('marital_status');
    else if (!rule.marital_status.includes(fields.marital_status)) failed.push('marital_status');
  }

  if (rule.age_min != null || rule.age_max != null) {
    if (fields.age == null) missing.add('age');
    else {
      if (rule.age_min != null && fields.age < rule.age_min) failed.push('age');
      if (rule.age_max != null && fields.age > rule.age_max) failed.push('age');
    }
  }

  if (rule.requires_ration_card) {
    if (fields.has_ration_card == null) missing.add('has_ration_card');
    else if (!fields.has_ration_card) failed.push('has_ration_card');
  }

  if (rule.requires_bpl) {
    if (fields.bpl == null) missing.add('bpl');
    else if (!fields.bpl) failed.push('bpl');
  }

  if (rule.pregnant != null) {
    if (fields.pregnant == null) missing.add('pregnant');
    else if (fields.pregnant !== rule.pregnant) failed.push('pregnant');
  }

  if (rule.child_condition) {
    if (fields.children == null) {
      missing.add('children');
    } else {
      const statuses = fields.children.map((c) => childStatus(c, rule.child_condition));
      matchedChildren = statuses.filter((s) => s === 'yes').length;
      if (matchedChildren === 0) {
        if (statuses.includes('unknown')) missing.add('children');
        else failed.push('children');
      }
    }
  }

  let status = 'eligible';
  if (failed.length) status = 'ineligible';
  else if (missing.size) status = 'unknown';

  return { status, missing: [...missing], failed, matchedChildren };
}

export function schemeValues(scheme, matchedChildren = 0) {
  const count = scheme.per_child ? Math.max(matchedChildren, 1) : 1;
  return {
    yearly: (scheme.yearly_value_inr || 0) * count,
    oneTime: (scheme.one_time_value_inr || 0) * count,
  };
}

/**
 * Match all schemes and add up the money.
 * - yearlyTotal counts only benefits paid every year.
 * - oneTimeTotal is kept separate so a one-off benefit is never called "per year".
 * - Within an exclusive_group (e.g. two pensions) only the largest is counted.
 */
export function matchSchemes(schemes, fields) {
  const eligible = [];
  const unknown = [];
  for (const scheme of schemes) {
    const result = evaluateScheme(scheme, fields);
    if (result.status === 'eligible') {
      eligible.push({ scheme, matchedChildren: result.matchedChildren, ...schemeValues(scheme, result.matchedChildren) });
    } else if (result.status === 'unknown') {
      unknown.push({ scheme, missing: result.missing });
    }
  }

  const groups = new Map();
  let yearlyTotal = 0;
  let oneTimeTotal = 0;
  for (const item of eligible) {
    oneTimeTotal += item.oneTime;
    const group = item.scheme.exclusive_group;
    if (!group) {
      yearlyTotal += item.yearly;
      continue;
    }
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(item);
  }

  const exclusive = [];
  for (const items of groups.values()) {
    yearlyTotal += Math.max(...items.map((i) => i.yearly));
    if (items.length > 1) exclusive.push(items.map((i) => i.scheme.id));
  }

  return { eligible, unknown, yearlyTotal, oneTimeTotal, exclusive };
}

// Order in which unknown details are asked about.
export const QUESTION_PRIORITY = ['age', 'marital_status', 'has_ration_card', 'bpl', 'children', 'pregnant', 'state'];

/** The next detail worth asking about, or null if nothing can change the result. */
export function nextQuestionField(schemes, fields, alreadyAsked = []) {
  const needed = new Set();
  for (const scheme of schemes) {
    const result = evaluateScheme(scheme, fields);
    if (result.status === 'unknown') result.missing.forEach((m) => needed.add(m));
  }
  return QUESTION_PRIORITY.find((f) => needed.has(f) && !alreadyAsked.includes(f)) ?? null;
}
