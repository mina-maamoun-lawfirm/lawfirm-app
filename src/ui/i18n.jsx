// English option for the screens. Each person picks it for themselves (kept on the device).
// The app is written in Arabic; in English mode the visible text is swapped through a dictionary as it
// appears on screen. Things people typed (clients, items, notes) stay as typed, and printed papers /
// WhatsApp messages are separate documents, so they stay Arabic.
import { h } from 'preact';
const KEY = 'lf.lang';
export const getLang = () => { try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'ar'; } catch { return 'ar'; } };
export function setLang(l) { try { localStorage.setItem(KEY, l); } catch { /* ignore */ } location.reload(); }

const AR = /[\u0600-\u06FF]/;
const LETTERS = /[\u0621-\u064A]/;
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const digits = (s) => s.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٬/g, ',').replace(/٫/g, '.').replace(/٪/g, '%').replace(/،/g, ',').replace(/؟/g, '?').replace(/؛/g, ';');
const WORDS = [
  ['الأحد', 'Sunday'], ['الإثنين', 'Monday'], ['الاثنين', 'Monday'], ['الاتنين', 'Monday'], ['التلات', 'Tuesday'], ['الأربع', 'Wednesday'], ['الثلاثاء', 'Tuesday'], ['الأربعاء', 'Wednesday'], ['الخميس', 'Thursday'], ['الجمعة', 'Friday'], ['السبت', 'Saturday'],
  ['يناير', 'January'], ['فبراير', 'February'], ['مارس', 'March'], ['أبريل', 'April'], ['إبريل', 'April'], ['مايو', 'May'], ['يونيو', 'June'], ['يوليو', 'July'], ['أغسطس', 'August'],
  ['سبتمبر', 'September'], ['أكتوبر', 'October'], ['نوفمبر', 'November'], ['ديسمبر', 'December'], ['ص', 'AM'], ['م', 'PM'], ['ج.م.', 'EGP'], ['جنيه', 'EGP'],
];

let exact = null, patterns = [];
export function loadDict(dict) {
  exact = new Map(); patterns = [];
  for (const [ar, en] of Object.entries(dict)) {
    if (!en) continue;
    const k = norm(ar);
    if (k.includes('{}')) {
      const parts = k.split('{}').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      patterns.push({ re: new RegExp('^' + parts.join('(.*?)') + '$'), en, len: k.length });
    } else exact.set(k, en);
  }
  patterns.sort((a, b) => b.len - a.len);
}

/** Translate one piece of visible text (keeps surrounding spaces). */
export function tr(s) {
  if (!exact || !s || !AR.test(s) && !/[٠-٩]/.test(s)) return s;
  const lead = s.match(/^\s*/)[0], tail = s.match(/\s*$/)[0];
  const k = norm(s);
  let out = exact.get(k);
  if (out == null) {
    for (const p of patterns) {
      const m = k.match(p.re);
      if (m) { let i = 1; out = p.en.replace(/\{\}/g, () => tr(m[i++] ?? '')); break; }
    }
  }
  if (out == null) {
    // dates and times built from Arabic month/day names, otherwise leave it (it's data someone typed)
    const words = k.split(/(\s+|،|\/)/);
    if (words.every((w) => !LETTERS.test(w) || WORDS.some(([a]) => a === w))) out = words.map((w) => (WORDS.find(([a]) => a === w) || [0, w])[1]).join('');
    else out = k;
  }
  return lead + digits(out) + tail;
}

const ATTRS = ['placeholder', 'title', 'aria-label'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'SELECT_']);
const done = new WeakMap(); // text node -> last text we wrote, so our own change isn't translated again

function setA(el, a, v) { const t = tr(v); if (t !== v) el.setAttribute(a, t); } // same value again would trigger another change → endless loop
function skipAttr(el) { return !!el?.closest?.('[data-noi18n]'); }
function skip(el) { for (let e = el; e; e = e.parentElement) { if (SKIP.has(e.tagName) || e.isContentEditable || e.hasAttribute?.('data-noi18n')) return true; } return false; }
function doText(n) {
  if (done.get(n) === n.data || skip(n.parentElement)) return;
  const t = tr(n.data); if (t !== n.data) n.data = t; done.set(n, n.data);
}
function doEl(el) {
  if (el.nodeType !== 1 || skipAttr(el)) return;
  for (const a of ATTRS) { const v = el.getAttribute(a); if (v && AR.test(v) && !skipAttr(el)) setA(el, a, v); }
  if (el.tagName === 'OPTION' && AR.test(el.textContent)) { /* options are text nodes too */ }
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) doText(n);
    else for (const a of ATTRS) { const v = n.getAttribute(a); if (v && AR.test(v) && !skipAttr(n)) setA(n, a, v); }
  }
}

/** Switch the page to English (call once at start when the person picked English). */
export async function startEnglish() {
  const dict = (await import('../i18n/en.json')).default;
  loadDict(dict);
  const html = document.documentElement; html.lang = 'en'; html.dir = 'ltr';
  doEl(document.body);
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') { const v = m.target.getAttribute(m.attributeName); if (v && AR.test(v) && !skipAttr(m.target)) setA(m.target, m.attributeName, v); }
      else m.addedNodes.forEach((n) => (n.nodeType === 3 ? doText(n) : doEl(n)));
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  for (const f of ['alert', 'confirm', 'prompt']) { const o = window[f].bind(window); window[f] = (msg, ...a) => o(tr(String(msg ?? '')), ...a); }
}

/** Language switch (same buttons on phone and PC). The two labels never get translated. */
export function LangSeg() {
  const l = getLang();
  return <div class="seg" data-noi18n>{[['ar', 'عربي'], ['en', 'English']].map(([k, t]) => <button key={k} aria-pressed={l === k} onClick={() => l !== k && setLang(k)}>{t}</button>)}</div>;
}
