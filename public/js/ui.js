// Small DOM helpers and icons.

const svg = (body) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  mic: svg('<rect x="9" y="2" width="6" height="12" rx="3" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8"/>'),
  pause: svg('<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>'),
  stop: svg('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>'),
  camera: svg('<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13" r="4"/>'),
  speaker: svg('<path d="M4 9v6h4l5 5V4L8 9z" fill="currentColor"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>'),
  home: svg('<path d="M3 11l9-8 9 8M5 10v11h14V10"/>'),
  keyboard: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
  replay: svg('<path d="M3 12a9 9 0 1 0 3-6.7M3 3v5h5"/>'),
  yes: svg('<path d="M4 13l5 5L20 6"/>'),
  no: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  unsure: svg('<path d="M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18h.01"/><circle cx="12" cy="12" r="10"/>'),
  document: svg('<path d="M6 2h9l4 4v16H6zM15 2v4h4M9 12h7M9 16h7"/>'),
  office: svg('<path d="M3 21h18M5 21V5l7-3 7 3v16M9 9h1M14 9h1M9 13h1M14 13h1M10 21v-4h4v4"/>'),
  rupee: svg('<path d="M6 4h12M6 9h12M6 4h4a5 5 0 0 1 0 10H7l8 7"/>'),
  shield: svg('<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5zM12 8v5M12 16h.01"/>'),
  calendar: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  play: svg('<path d="M7 4l13 8-13 8z" fill="currentColor"/>'),
  print: svg('<path d="M7 9V3h10v6M7 18H4V9h16v9h-3M7 14h10v7H7z"/>'),
  download: svg('<path d="M12 3v12M7 11l5 5 5-5M4 21h16"/>'),
  share: svg('<circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/>'),
  trash: svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>'),
  history: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>'),
};

export const SCHEME_ICONS = { pension: '🪙', mother: '🤱', school: '🎒', gas: '🔥', elder: '👵' };

export const $ = (selector, root = document) => root.querySelector(selector);

/** el('button', {class: 'x', onclick}, 'text', child) */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'html') node.innerHTML = value; // only used with our own icon strings
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export const icon = (name) => el('span', { class: 'icon', html: ICONS[name] });

/** Button with an icon and an optional label. */
export function button(iconName, label, onclick, extra = {}) {
  return el('button', { type: 'button', onclick, ...extra }, icon(iconName), label ? el('span', {}, label) : null);
}

/** Text in her language first, the other language smaller underneath. */
export function bilingual(text, language) {
  const [main, other] = language === 'en' ? ['en', 'hi'] : ['hi', 'en'];
  return el('div', { class: 'bi' }, el('p', { class: 'main', lang: main }, text[main]), el('p', { class: 'other', lang: other }, text[other]));
}
