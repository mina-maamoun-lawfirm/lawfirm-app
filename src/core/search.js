// One search for the lawyer's screens: cases and administrative works, clients (with their phones), powers of attorney and archive files.
// Pure: gets the lists and the typed text, returns groups of results; the screen decides what a tap on each one opens.
import { loose } from './lists.js';
import { caseTitle } from './cases.js';
import { inoLabel, digitsOnly } from './works.js';
import { poaTitle, poaKey, fileKey } from './archive.js';

/** Every word typed has to be somewhere in the text (order doesn't matter), so «نور ٢٠٢٤» finds a case of «نور» filed in 2024. */
export const matches = (hay, q) => { const h = loose(hay); const ws = String(q ?? '').split(/\s+/).map(loose).filter(Boolean); return ws.length > 0 && ws.every((w) => h.includes(w)); };

/** «١٢٣/٢٠٢٤» or «123 / 2024» → ['123', '2024'], else null. */
const pair = (q) => { const m = String(q ?? '').trim().match(/^([\d٠-٩۰-۹]+)\s*[\/\\-]\s*([\d٠-٩۰-۹]+)$/); return m ? [digitsOnly(m[1]), digitsOnly(m[2])] : null; };
const sameNo = (v, n) => digitsOnly(v) === n && n !== '';

/** The phones typed for a client may hold two numbers; keep the digits only so «0100 123 4567» finds «01001234567». */
export const phoneDigits = (s) => digitsOnly(s);

export const GROUPS = { works: 'الأعمال الإدارية', cases: 'القضايا', clients: 'الموكلين', poas: 'التوكيلات', archive: 'ملفات الحفظ' };

/**
 * @returns {{g: string, label: string, items: {kind: string, id: string, title: string, sub: string, phone?: string}[]}[]} only the groups that found something.
 * Items per group are capped (the screen can ask for more by raising `per`).
 */
export function searchAll(q, { entities = [], cases = [], poas = [], archive = [], phones = {} } = {}, per = 6) {
  const text = String(q ?? '').trim();
  if (!text) return [];
  const ent = Object.fromEntries(entities.map((e) => [e.id, e]));
  const nameOf = (id, fb = '') => ent[id]?.name || fb;
  const pr = pair(text);
  const dg = phoneDigits(text);
  const asPhone = dg.length >= 4 && dg.length >= text.replace(/\s/g, '').length - 2; // mostly digits: look in the phones too
  const out = { works: [], cases: [], clients: [], poas: [], archive: [] };

  for (const e of entities) {
    if (e.type === 'office' || e.off) continue;
    const ph = phones[e.id] || '';
    if (matches(e.name, text) || (asPhone && phoneDigits(ph).includes(dg))) out.clients.push({ kind: 'client', id: e.id, title: e.name, sub: ph, phone: ph });
  }
  for (const c of cases) {
    if (c.pending && !c.by) continue;
    const cl = nameOf(c.cc);
    const byNo = pr && ((sameNo(c.no, pr[0]) && sameNo(c.year, pr[1])) || (c.work && +c.ino > 0 && sameNo(c.ino, pr[0]) && sameNo(c.iyr, pr[1])));
    const hit = byNo || (!pr && matches([caseTitle(c), cl, c.court, c.opponent, c.subject, c.no, c.year, inoLabel(c), c.fileNo, c.workType].join(' '), text));
    if (!hit) continue;
    const sub = c.work ? [cl, c.court, inoLabel(c) && `رقم ${inoLabel(c)}`].filter(Boolean).join(' · ') : [cl, c.opponent && `ضد ${c.opponent}`, c.court].filter(Boolean).join(' · ');
    out[c.work ? 'works' : 'cases'].push({ kind: c.work ? 'work' : 'case', id: c.id, title: caseTitle(c), sub });
  }
  for (const p of poas) {
    if (p.pending && !p.by) continue;
    const names = (p.names || []).join('، ');
    if (matches(poaKey(p), text) || (pr && sameNo(p.no, pr[0]) && sameNo(p.year, pr[1]))) out.poas.push({ kind: 'poa', id: p.id, title: 'توكيل ' + poaTitle(p), sub: names });
  }
  for (const f of archive) {
    if (f.pending) continue;
    const cl = nameOf(f.cc, f.client || '');
    if (matches(fileKey(f, cl), text) || (pr && sameNo(f.caseNo, pr[0]) && sameNo(f.year, pr[1]))) out.archive.push({ kind: 'archive', id: f.id, title: [cl, f.subject].filter(Boolean).join(' — ') || 'ملف', sub: [f.caseNo && `${f.caseNo}${f.year ? '/' + f.year : ''}`, f.box && `${f.box}${f.no ? ' رقم ' + f.no : ''}`, f.status].filter(Boolean).join(' · ') });
  }
  return Object.keys(GROUPS).filter((g) => out[g].length).map((g) => ({ g, label: GROUPS[g], total: out[g].length, items: out[g].slice(0, per) }));
}
