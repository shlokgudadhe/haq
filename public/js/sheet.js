// Checklist screen for people who cannot read, and the printable one-page sheet.

import { el, button, icon, bilingual, SCHEME_ICONS } from './ui.js';
import { storage } from './storage.js';
import * as T from './templates.js';

export const checkedLabel = (scheme) =>
  scheme.is_demo_data
    ? `Demo data, not yet verified · ${scheme.last_checked}`
    : `Rules checked: ${scheme.last_checked}`;

const docPath = (doc) => `icons/docs/${doc.icon}`;

function readList(scheme) {
  const lines = [T.documentsIntro(scheme), ...scheme.documents.map(T.documentLine), T.placeLine(scheme), T.feeLine([scheme])];
  return { hi: lines.map((l) => l.hi).join(' '), en: lines.map((l) => l.en).join(' ') };
}

/** Build the checklist screen. say(text) speaks a {hi, en} pair. */
export function renderSheet(container, { schemes, result, language, say }) {
  const pick = (hi, en) => (language === 'en' ? en : hi);
  const speakButton = (text, label) =>
    button('speaker', null, () => say(text), { class: 'speak', 'aria-label': label });

  const cards = schemes.map((scheme) => {
    const items = scheme.documents.map((doc, i) => {
      const box = el('input', {
        type: 'checkbox',
        checked: storage.isTicked(scheme.id, doc.id),
        onchange: (e) => storage.setTick(scheme.id, doc.id, e.target.checked),
      });
      return el(
        'li', {},
        el('label', {}, box, el('img', { src: docPath(doc), alt: '', width: 56, height: 56 }),
          bilingual({ hi: doc.name_hi, en: doc.name_en }, language)),
        speakButton(T.documentLine(doc, i), `Read: ${doc.name_en}`),
      );
    });
    const fee = T.feeLine([scheme]);
    return el(
      'article', { class: 'card sheet-card' },
      el('h2', {}, el('span', { class: 'emoji', 'aria-hidden': 'true' }, SCHEME_ICONS[scheme.icon] ?? '📄'),
        ` ${pick(scheme.name_hi, scheme.name_en)}`),
      button('speaker', pick('पूरी सूची सुनिए', 'Read the whole list'), () => say(readList(scheme)), { class: 'btn primary read-all' }),
      el('ul', { class: 'checklist' }, items),
      el('div', { class: 'place' }, icon('office'),
        bilingual({ hi: scheme.where_to_apply_hi, en: scheme.where_to_apply_en }, language),
        speakButton(T.placeLine(scheme), 'Read where to go')),
      el('div', { class: 'fee-strip' }, icon('shield'), bilingual(fee, language), speakButton(fee, 'Read the fee warning')),
      el('p', { class: 'checked' }, icon('calendar'), `${checkedLabel(scheme)} · `,
        el('a', { href: scheme.source_url, target: '_blank', rel: 'noopener' }, 'Source')),
    );
  });

  const error = el('p', { class: 'error', role: 'alert', hidden: true });
  const withBusy = async (task) => {
    error.hidden = true;
    try {
      await task();
    } catch (err) {
      if (err.name === 'AbortError') return; // she closed the share menu
      console.error(err);
      error.textContent = pick('PDF नहीं बन पाया। "छापें" बटन आज़माइए।', 'Could not make the PDF. Try the Print button.');
      error.hidden = false;
    }
  };

  container.replaceChildren(
    el('div', { class: 'sheet-actions' },
      button('download', 'PDF', () => withBusy(() => downloadPdf(schemes, result)), { class: 'btn' }),
      button('print', pick('छापें', 'Print'), () => window.print(), { class: 'btn' }),
      button('share', pick('भेजें', 'Share'), () => withBusy(() => share(schemes, result)), { class: 'btn' })),
    error,
    ...cards,
  );
}

// ---------------------------------------------------------------- PDF
// jsPDF cannot shape Devanagari correctly, so each page is drawn on a canvas
// (the browser shapes the text) and placed into the PDF as an image.

const W = 1240;
const H = 1754;
const FONT = '"Noto Sans Devanagari", "Nirmala UI", "Mangal", sans-serif';

const loadImage = (src) =>
  new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });

function details(fields) {
  if (!fields) return [];
  const rows = [];
  if (fields.age != null) rows.push(`उम्र / Age: ${fields.age}`);
  const marital = { widowed: 'विधवा / Widow', married: 'विवाहित / Married', separated: 'अलग / Separated', single: 'अविवाहित / Single' };
  if (marital[fields.marital_status]) rows.push(`स्थिति / Status: ${marital[fields.marital_status]}`);
  if (fields.children?.length) {
    const list = fields.children.map((c) => {
      const who = { daughter: 'बेटी / daughter', son: 'बेटा / son' }[c.relation] ?? 'बच्चा / child';
      return c.class ? `${who} (कक्षा / class ${c.class})` : who;
    });
    rows.push(`बच्चे / Children: ${list.join('; ')}`);
  }
  if (fields.has_ration_card != null) rows.push(`राशन कार्ड / Ration card: ${fields.has_ration_card ? 'हाँ / Yes' : 'नहीं / No'}`);
  if (fields.bpl != null) rows.push(`BPL: ${fields.bpl ? 'हाँ / Yes' : 'नहीं / No'}`);
  return rows;
}

async function drawPage(scheme, fields) {
  const canvas = el('canvas', { width: W, height: H });
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.textBaseline = 'top';
  let y = 50;
  const left = 70;

  const text = (value, { size = 30, bold = false, x = left, color = '#1d1308', gap = 8 } = {}) => {
    g.font = `${bold ? '700' : '400'} ${size}px ${FONT}`;
    g.fillStyle = color;
    const width = W - x - left;
    let line = '';
    for (const word of String(value).split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > width) {
        g.fillText(line, x, y);
        y += size * 1.4;
        line = word;
      } else line = next;
    }
    g.fillText(line, x, y);
    y += size * 1.4 + gap;
  };
  const rule = () => {
    g.fillStyle = '#e8861a';
    g.fillRect(left, y, W - 2 * left, 4);
    y += 20;
  };

  text('हक़ · Haq — आवेदन पर्ची / Application sheet', { size: 28, color: '#8a4b00' });
  text(`${scheme.name_hi} / ${scheme.name_en}`, { size: 44, bold: true });
  text(scheme.benefit_hi, { size: 28, gap: 0 });
  text(scheme.benefit_en, { size: 22, color: '#555', gap: 0 });
  if (scheme.is_demo_data) text('नमूना रकम और नियम, पक्के नहीं · Demo amounts and rules, not verified', { size: 22, bold: true, color: '#9d150c' });
  else y += 8;
  rule();

  text('आवेदक / Applicant', { size: 30, bold: true });
  text('नाम / Name: ______________________________', { size: 28 });
  text('गाँव / Village: ______________________________', { size: 28 });
  for (const row of details(fields)) text(row, { size: 24, gap: 0 });
  y += 14;
  rule();

  text('ये कागज़ लाइए / Documents to bring', { size: 30, bold: true });
  for (const doc of scheme.documents) {
    const image = await loadImage(docPath(doc));
    const top = y;
    g.strokeStyle = '#1d1308';
    g.lineWidth = 4;
    g.strokeRect(left, top + 16, 42, 42);
    if (storage.isTicked(scheme.id, doc.id)) {
      g.beginPath();
      g.moveTo(left + 8, top + 37);
      g.lineTo(left + 18, top + 48);
      g.lineTo(left + 35, top + 25);
      g.stroke();
    }
    if (image) g.drawImage(image, left + 66, top, 74, 74);
    y = top + 2;
    text(doc.name_hi, { size: 28, x: left + 165, gap: 0 });
    text(doc.name_en, { size: 21, x: left + 165, color: '#555', gap: 0 });
    y = Math.max(y, top + 74) + 12;
  }
  y += 6;
  rule();

  text('कहाँ जाएँ / Where to go', { size: 30, bold: true });
  text(scheme.where_to_apply_hi, { size: 28, gap: 0 });
  text(scheme.where_to_apply_en, { size: 22, color: '#555' });

  const fee = T.feeLine([scheme]);
  y += 6;
  text(`⚠ ${fee.hi}`, { size: 29, bold: true, color: '#9d150c', gap: 0 });
  text(fee.en, { size: 22, color: '#9d150c' });

  // Footer sits at the bottom unless a long list has already reached it.
  y = Math.max(y + 10, H - 180);
  rule();
  text('योग्य लग रही हैं; अंतिम फ़ैसला दफ़्तर करेगा। / Seems eligible; the office decides.', { size: 21, gap: 0 });
  text(checkedLabel(scheme), { size: 21, gap: 0 });
  text(`Source: ${scheme.source_url}`, { size: 19, color: '#555', gap: 0 });
  return canvas;
}

let jsPdfLoading;
function loadJsPdf() {
  jsPdfLoading ??= new Promise((resolve, reject) => {
    const script = el('script', { src: 'vendor/jspdf.umd.min.js' });
    script.onload = () => resolve(window.jspdf.jsPDF);
    script.onerror = () => {
      jsPdfLoading = undefined;
      reject(new Error('could not load jsPDF'));
    };
    document.head.append(script);
  });
  return jsPdfLoading;
}

/** One A4 page per scheme. */
export async function buildPdf(schemes, result) {
  const JsPdf = await loadJsPdf();
  await document.fonts?.ready;
  const pdf = new JsPdf({ unit: 'mm', format: 'a4' });
  for (const [i, scheme] of schemes.entries()) {
    const canvas = await drawPage(scheme, result?.fields);
    if (i) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.85), 'JPEG', 0, 0, 210, 297);
  }
  return pdf;
}

async function downloadPdf(schemes, result) {
  (await buildPdf(schemes, result)).save('haq-checklist.pdf');
}

export function shareText(schemes) {
  return schemes
    .map((s) => [
      `*${s.name_hi} / ${s.name_en}*`,
      ...s.documents.map((d) => `☐ ${d.name_hi} (${d.name_en})`),
      `कहाँ: ${s.where_to_apply_hi}`,
      T.feeLine([s]).hi,
      checkedLabel(s),
    ].join('\n'))
    .join('\n\n');
}

async function share(schemes, result) {
  const pdf = await buildPdf(schemes, result);
  const file = new File([pdf.output('blob')], 'haq-checklist.pdf', { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: 'Haq checklist' });
  } else {
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText(schemes))}`, '_blank', 'noopener');
  }
}
