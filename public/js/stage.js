// The voice-first talk screen: one big picture for what Haq is saying right now,
// a short caption, and nothing else to read. Full text stays behind a button.

import { el, ICONS, SCHEME_ICONS, $ } from './ui.js';
import { rupees } from './templates.js';

const QUESTION_PICTURES = {
  age: '🎂', marital_status: '👤', has_ration_card: 'img:ration_card.svg', bpl: '🏠', children: '🎒',
  pregnant: '🤱', state: '📍', confirm: '✅', change: '✏️', sheet: '🖨️', topic: '💬',
};

const big = (emoji) => el('span', { class: 'big-emoji', 'aria-hidden': 'true' }, emoji);
const bigIcon = (name) => el('span', { class: `big-icon ${name}`, html: ICONS[name] });
const docImage = (file) => el('img', { src: `icons/docs/${file}`, alt: '' });

function picture(message, context) {
  const { expect, scheme, result, pendingNumber } = context;
  if (message.kind === 'total' && result) {
    return el('div', { class: 'big-money' },
      result.yearlyTotal ? el('strong', {}, rupees(result.yearlyTotal)) : null,
      result.yearlyTotal ? el('span', {}, '📅 हर साल · per year') : null,
      result.oneTimeTotal ? el('strong', {}, `${result.yearlyTotal ? '+ ' : ''}${rupees(result.oneTimeTotal)}`) : null,
      result.oneTimeTotal ? el('span', {}, 'एक बार · once') : null,
      el('span', { class: 'demo-tag' }, 'नमूना रकम · demo amounts'));
  }
  if (message.kind === 'fee') return bigIcon('shield');
  if (message.kind === 'doc') return docImage(message.icon);
  if (message.kind === 'place') return bigIcon('office');
  if (message.kind === 'scheme') return big(SCHEME_ICONS[scheme?.icon] ?? '📄');
  if (message.kind === 'question') {
    if (expect?.field === 'confirmNumber') return el('strong', { class: 'big-number' }, String(pendingNumber));
    if (expect?.field === 'details') return big('📄');
    const found = QUESTION_PICTURES[expect?.field];
    if (found?.startsWith('img:')) return docImage(found.slice(4));
    return big(found ?? '🙏');
  }
  return bigIcon('speaker');
}

/** Show the line being spoken. */
export function showOnStage(message, language, context = {}) {
  $('#visual').replaceChildren(picture(message, context));
  const [main, other] = language === 'en' ? ['en', 'hi'] : ['hi', 'en'];
  const caption = $('#caption');
  caption.textContent = message[main];
  caption.lang = main;
  caption.classList.toggle('long', message[main].length > 90);
  $('#captionSmall').textContent = message[other];
  if (message.kind !== 'question') showHeard('');
}

const ENGINES = { groq: 'Groq', local: 'local', browser: 'browser', typed: 'typed' };

/** What Haq heard from her (and which engine heard it), so mistakes are noticed. */
export function showHeard(text, engine) {
  const node = $('#heard');
  node.replaceChildren();
  if (!text) return;
  node.append(`“${text}”`);
  if (ENGINES[engine]) node.append(' ', el('small', { class: 'engine' }, ENGINES[engine]));
}

export function clearStage() {
  $('#visual').replaceChildren(big('🙏'));
  $('#caption').textContent = '';
  $('#captionSmall').textContent = '';
  showHeard('');
  $('#schemeRow').replaceChildren();
}

/** One round picture button per matched scheme; opens its papers. */
export function showSchemeRow(schemes, language, onPick) {
  $('#schemeRow').replaceChildren(
    ...schemes.map((s) =>
      el('button', { type: 'button', class: 'scheme-chip', 'data-scheme': s.id, onclick: () => onPick(s.id), 'aria-label': `${s.name_en}: documents` },
        el('span', { class: 'emoji', 'aria-hidden': 'true' }, SCHEME_ICONS[s.icon] ?? '📄'),
        el('span', {}, language === 'en' ? s.name_en : s.name_hi))),
  );
}
