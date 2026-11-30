import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyFields, matchSchemes, evaluateScheme, nextQuestionField } from '../public/js/matching.js';

const { schemes } = JSON.parse(readFileSync(new URL('./fixtures/schemes.json', import.meta.url), 'utf8'));
const scheme = (id) => schemes.find((s) => s.id === id);
const person = (over) => ({ ...emptyFields(), gender: 'female', ...over });
const ids = (result) => result.eligible.map((e) => e.scheme.id).sort();
const daughter = (cls, over = {}) => ({ relation: 'daughter', age: null, in_school: true, class: cls, ...over });

test('widow, 42, BPL with ration card and a daughter in class 6', () => {
  const result = matchSchemes(schemes, person({
    age: 42, marital_status: 'widowed', bpl: true, has_ration_card: true, pregnant: false,
    children: [daughter(6), daughter(null, { in_school: null })],
  }));
  assert.deepEqual(ids(result), ['gas_connection', 'girl_scholarship', 'widow_pension']);
  assert.equal(result.yearlyTotal, 6000 + 3000);
  assert.equal(result.oneTimeTotal, 1600);
});

test('scholarship is counted once per eligible daughter', () => {
  const result = matchSchemes([scheme('girl_scholarship')], person({ has_ration_card: true, children: [daughter(3), daughter(8), daughter(12)] }));
  assert.equal(result.yearlyTotal, 6000);
});

test('only one of two pensions is added to the total', () => {
  const result = matchSchemes(schemes, person({
    age: 65, marital_status: 'widowed', bpl: true, has_ration_card: false, pregnant: false, children: [],
  }));
  assert.deepEqual(ids(result), ['old_age_pension', 'widow_pension']);
  assert.equal(result.yearlyTotal, 6000);
  assert.equal(result.exclusive.length, 1);
});

test('unknown details give "unknown", not a mismatch', () => {
  const result = evaluateScheme(scheme('widow_pension'), person({ marital_status: 'widowed' }));
  assert.equal(result.status, 'unknown');
  assert.deepEqual(result.missing.sort(), ['age', 'bpl']);
});

test('a known failing condition wins over unknown ones', () => {
  assert.equal(evaluateScheme(scheme('widow_pension'), person({ marital_status: 'married' })).status, 'ineligible');
});

test('age limits are inclusive', () => {
  const base = { bpl: true };
  assert.equal(evaluateScheme(scheme('old_age_pension'), person({ ...base, age: 59 })).status, 'ineligible');
  assert.equal(evaluateScheme(scheme('old_age_pension'), person({ ...base, age: 60 })).status, 'eligible');
});

test('child outside the class range does not qualify; no children is ineligible', () => {
  const s = scheme('girl_scholarship');
  assert.equal(evaluateScheme(s, person({ has_ration_card: true, children: [daughter(12)] })).status, 'ineligible');
  assert.equal(evaluateScheme(s, person({ has_ration_card: true, children: [] })).status, 'ineligible');
  assert.equal(evaluateScheme(s, person({ has_ration_card: true, children: [daughter(null, { in_school: null })] })).status, 'unknown');
  assert.equal(evaluateScheme(s, person({ has_ration_card: true, children: [{ relation: 'son', in_school: true, class: 4 }] })).status, 'ineligible');
});

test('next question follows priority and skips ones already asked', () => {
  const fields = person({ marital_status: 'widowed', children: [daughter(6)] });
  assert.equal(nextQuestionField(schemes, fields), 'age');
  assert.equal(nextQuestionField(schemes, fields, ['age']), 'has_ration_card');
});

test('age 70 is not asked about pregnancy', () => {
  const fields = person({ age: 70, marital_status: 'widowed', bpl: true, has_ration_card: true, children: [] });
  assert.equal(nextQuestionField(schemes, fields), null);
});

test('every scheme has the data the app needs', () => {
  for (const s of schemes) {
    for (const key of ['id', 'name_en', 'name_hi', 'benefit_en', 'benefit_hi', 'condition_en', 'condition_hi', 'where_to_apply_en', 'where_to_apply_hi', 'source_url', 'last_checked']) {
      assert.ok(s[key], `${s.id} is missing ${key}`);
    }
    assert.ok(s.documents.length > 0);
    for (const d of s.documents) {
      assert.ok(readFileSync(new URL(`../public/icons/docs/${d.icon}`, import.meta.url)).length, `${d.icon} missing`);
    }
    assert.equal(typeof s.is_demo_data, 'boolean');
  }
});
