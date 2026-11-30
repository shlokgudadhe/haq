// Keeps the app, scheme data, checklists and Haq's voice available without
// internet. Bump VERSION when files are added to or removed from SHELL.

const VERSION = 'haq-v16';
// Voice clips are kept across app updates; "Delete my data" clears them.
const VOICE = 'haq-voice-v1';
const VOICE_LIMIT = 400;
const DOC_ICONS = ['aadhaar', 'address', 'age_proof', 'bank_passbook', 'death_certificate', 'health_card', 'mobile', 'other', 'photo', 'ration_card', 'school_certificate'];
const SHELL = [
  './', 'index.html', 'css/styles.css', 'manifest.webmanifest', 'data/schemes.json', 'vendor/jspdf.umd.min.js',
  'icons/icon-192.png', 'icons/icon-512.png',
  ...['app', 'api', 'conversation', 'keywords', 'matching', 'mic', 'paper', 'questions', 'sheet', 'speech', 'stage', 'storage', 'templates', 'ui', 'vad'].map((n) => `js/${n}.js`),
  ...DOC_ICONS.map((n) => `icons/docs/${n}.svg`),
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== VOICE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/**
 * Haq's voice: the same sentence always sounds the same, so each clip is kept
 * after it is first made. Saved results can then be heard with no internet.
 * The sentence is turned into a hash, so it never appears in a URL.
 */
async function voiceClip(request) {
  const body = await request.clone().text();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const key = new Request(`/__voice/${hex}`);
  const cache = await caches.open(VOICE);
  const saved = await cache.match(key);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(key, response.clone());
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - VOICE_LIMIT))) await cache.delete(old);
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (request.method === 'POST' && url.pathname === '/api/speak') {
    event.respondWith(voiceClip(request));
    return;
  }
  if (request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  // Network first, so a new deploy (and new scheme rules) shows up at once;
  // the saved copy is used when there is no internet.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => (await caches.match(request, { ignoreSearch: true })) ?? (request.mode === 'navigate' ? caches.match('index.html') : Response.error())),
  );
});
