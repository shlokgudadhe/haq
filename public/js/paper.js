// "Read any paper aloud": photograph a notice or form and hear it explained.
// The photo is shrunk on the phone, sent once, and never stored.

import { el, button, icon, bilingual } from './ui.js';
import * as api from './api.js';
import * as T from './templates.js';
import { speakableMoney } from './templates.js';

export async function shrink(file, max = 1600) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, max / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = el('canvas', {
      width: Math.round(image.naturalWidth * scale),
      height: Math.round(image.naturalHeight * scale),
    });
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Turn the model's reading into what Haq says. */
export function paperText(doc) {
  doc = { ...doc, amount: doc.amount ? speakableMoney(doc.amount, 'hi') : null };
  const hi = [speakableMoney(doc.summary_spoken_hi, 'hi'), doc.action_needed];
  const en = [doc.display_en];
  // Add the date and amount only if the explanation did not already say them.
  const said = hi.join(' ');
  const digits = (value) => String(value ?? '').replace(/\D/g, '');
  const mentions = (value) => digits(value) && said.replace(/\D/g, ' ').split(' ').some((n) => n && digits(value).includes(n) && n.length >= 2);
  if (doc.deadline && !said.includes(doc.deadline) && !said.includes(speakableMoney(doc.deadline, 'hi'))) {
    hi.push(`आख़िरी तारीख़: ${speakableMoney(doc.deadline, 'hi')}।`);
    en.push(`Last date: ${speakableMoney(doc.deadline, 'en')}.`);
  }
  if (doc.amount && !mentions(doc.amount)) {
    hi.push(`रकम: ${doc.amount}।`);
    en.push(`Amount: ${doc.amount}.`);
  }
  if (doc.scam_warning) {
    hi.push('सावधान! किसी को OTP, PIN या पैसे मत देना। पहले दफ़्तर या भरोसेमंद व्यक्ति से पूछिए।');
    en.push('Careful! Do not give anyone an OTP, PIN or money. Ask the office or someone you trust first.');
  }
  hi.push('पक्का करने के लिए दफ़्तर या किसी भरोसेमंद व्यक्ति को भी दिखा लीजिए।');
  en.push('To be sure, also show it to the office or someone you trust.');
  return { hi: hi.filter(Boolean).join(' '), en: en.filter(Boolean).join(' ') };
}

export function renderPaper(container, { language, say }) {
  const pick = (hi, en) => (language === 'en' ? en : hi);
  const output = el('div', { class: 'paper-output', 'aria-live': 'polite' });
  const input = el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, id: 'paperInput' });

  const show = (text, { warn = false } = {}) => {
    output.replaceChildren(
      el('div', { class: warn ? 'fee-strip' : 'bubble haq' }, icon(warn ? 'shield' : 'document'), bilingual(text, language),
        button('speaker', null, () => say(text), { class: 'speak', 'aria-label': 'Read again' })),
    );
    say(text);
  };

  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    output.replaceChildren(el('p', { class: 'thinking' }, pick('कागज़ पढ़ रही हूँ…', 'Reading the paper…')));
    try {
      if (!navigator.onLine) return show(T.LINES.offline, { warn: true });
      const doc = await api.readDocument(await shrink(file), 'image/jpeg');
      if (!doc.readable) return show(T.LINES.paperUnreadable, { warn: true });
      show(paperText(doc), { warn: doc.scam_warning });
    } catch (err) {
      console.warn('paper reading failed', err.message);
      show(err.status === 503 ? T.LINES.paperNotSetUp : T.LINES.paperFailed, { warn: true });
    }
  });

  container.replaceChildren(
    button('camera', pick('फोटो खींचिए', 'Take a photo'), () => {
      // Say so before she takes a photo for nothing.
      if (!api.services.vision) return show(T.LINES.paperNotSetUp, { warn: true });
      say(T.LINES.paperIntro);
      input.click();
    }, { class: 'btn primary huge' }),
    input,
    el('p', { class: 'hint' }, pick(
      'हो सके तो आधार का पूरा नंबर ढक दीजिए। फोटो सहेजी नहीं जाती।',
      'Cover the full Aadhaar number if you can. The photo is not saved.',
    )),
    output,
  );
}
