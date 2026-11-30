import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Vad } from '../public/js/vad.js';

const pub = (path) => new URL(`../public/${path}`, import.meta.url);

/** Feed levels every 50 ms and return when the detector says it is done. */
function run(levelAt, ms = 31000) {
  const vad = new Vad();
  for (let time = 0; time <= ms; time += 50) {
    const state = vad.push(levelAt(time), time);
    if (state.done) return { ...state, time, vad };
  }
  return { done: null, vad };
}

test('stops about 1.5 s after she finishes speaking', () => {
  const result = run((t) => (t > 500 && t < 3000 ? 0.15 : 0.004));
  assert.equal(result.done, 'end');
  assert.ok(result.time >= 4450 && result.time <= 4700, `stopped at ${result.time}`);
});

test('hears her even if she speaks from the first moment', () => {
  assert.equal(run((t) => (t < 2000 ? 0.15 : 0.004)).done, 'end');
});

test('8 seconds of quiet counts as no speech', () => {
  const result = run(() => 0.004);
  assert.equal(result.done, 'no_speech');
  assert.equal(result.time, 8000);
});

test('loud steady background is reported as too noisy', () => {
  assert.equal(run(() => 0.07).vad.noisy, true);
  assert.equal(run(() => 0.004).vad.noisy, false);
});

test('the offline cache lists every file the app needs, and they all exist', () => {
  const sw = readFileSync(pub('sw.js'), 'utf8');
  for (const file of readdirSync(pub('js'))) assert.ok(sw.includes(`'${file.replace('.js', '')}'`), `sw.js misses js/${file}`);
  for (const file of readdirSync(pub('icons/docs'))) assert.ok(sw.includes(`'${file.replace('.svg', '')}'`), `sw.js misses ${file}`);
  for (const path of ['index.html', 'css/styles.css', 'manifest.webmanifest', 'vendor/jspdf.umd.min.js', 'icons/icon-192.png', 'icons/icon-512.png']) {
    assert.ok(existsSync(pub(path)), path);
  }
});

test('no API key is present in frontend files', () => {
  for (const file of readdirSync(pub('js'))) {
    assert.doesNotMatch(readFileSync(pub(`js/${file}`), 'utf8'), /gsk_[A-Za-z0-9]{20}|AIza[A-Za-z0-9_-]{20}/);
  }
});
