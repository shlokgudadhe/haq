import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { problems, buildEntry, diff, DOC_ICONS } from '../pipeline/validate.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const live = read('../public/data/schemes.json').schemes;
const fixture = read('./fixtures/schemes.json').schemes;

// Runs against the published data, including pipeline pull requests.
test('published scheme data is complete and valid', () => {
  assert.ok(live.length >= 5);
  for (const s of live) {
    assert.deepEqual(problems(s), [], s.id);
    for (const d of s.documents) assert.ok(existsSync(new URL(`../public/icons/docs/${d.icon}`, import.meta.url)), d.icon);
  }
});

test('every document icon the pipeline can pick exists', () => {
  for (const icon of Object.values(DOC_ICONS)) assert.ok(existsSync(new URL(`../public/icons/docs/${icon}`, import.meta.url)), icon);
});

test('a change in the rules is shown in the diff', () => {
  const current = { ...fixture[0], eligibility: { ...fixture[0].eligibility, age_min: 40 } };
  const entry = buildEntry(current, structuredClone(fixture[0]), '2026-12-07');
  assert.deepEqual(diff(current, entry).filter((c) => c.startsWith('eligibility')), ['eligibility.age_min: 40 → 18']);
  assert.equal(entry.is_demo_data, false);
  assert.equal(entry.id, current.id);
});

test('incomplete or odd extractions are rejected', () => {
  const current = fixture[0];
  assert.throws(() => buildEntry(current, {}, '2026-12-07'), /invalid/);
  assert.throws(() => buildEntry(current, { ...current, yearly_value_inr: 'lots' }, '2026-12-07'), /yearly_value_inr/);
  assert.throws(() => buildEntry(current, { ...current, eligibility: { ...current.eligibility, requires_bpl: null } }, '2026-12-07'), /requires_bpl/);
});

test('an unstated fee stays unknown, and unknown documents get a plain icon', () => {
  const current = fixture[0];
  const entry = buildEntry(current, { ...current, fee_inr: undefined, documents: [{ id: 'caste', name_en: 'Caste certificate', name_hi: 'जाति प्रमाण पत्र' }] }, '2026-12-07');
  assert.equal(entry.fee_inr, null);
  assert.deepEqual(entry.documents[0], { id: 'other_caste_certificate', name_en: 'Caste certificate', name_hi: 'जाति प्रमाण पत्र', icon: 'other.svg' });
});
