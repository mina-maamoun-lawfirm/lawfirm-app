// Old administrative works that live only in the archive (الحفظ).
// The archive sheet kept every administrative paper as a file, with the office's own small internal number (under 100)
// in the «case number» column. They came into the app as archive files only, so no work exists for them. This plans
// one work per file, with the number the office wrote, and links the file to it.
import { digitsOnly } from './works.js';
import { SMALL_NO } from './workConvert.js';
import { loose } from './lists.js';

const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const plain = (s) => { const t = tidy(s); return /^[\d٠-٩۰-۹]+$/.test(t) ? +digitsOnly(t) : NaN; };
const validYear = (y) => (/^(19[5-9]|20\d)\d$/.test(y) ? y : '');

/** Archive files that are administrative papers, not linked to anything yet. */
export const adminFiles = (archive = []) => archive.filter((f) => f.type !== 'قضية' && !f.caseId && !f.pending);

/** The case an archive file may really belong to: the same number and year, for the same client. */
export function caseFor(f, cases = []) {
  const n = plain(f.caseNo), y = digitsOnly(f.year);
  if (!(n > 0) || !y) return null;
  return cases.find((c) => !c.work && c.cc && c.cc === f.cc && plain(c.no) === n && digitsOnly(c.year) === y) || null;
}

/**
 * One plan per file, oldest first. The number under 100 is the internal number; the first file with a number keeps it
 * and a later one with the same number and year (or a number a work already has) is left without, to be typed by hand.
 * A number of 100 or more is the number of the paper itself (a report, a request…), so it goes in «رقم الطلب».
 * Returns [{f, workType, court, party, ino, iyr, no, year, clash, ofCase}].
 */
export function planWorks(files, { cases = [], bodies = [] } = {}) {
  const taken = new Set(cases.filter((c) => c.work && +c.ino > 0).map((c) => `${c.iyr}|${+c.ino}`));
  const sorted = files.slice().sort((a, b) => String(a.d || '9').localeCompare(String(b.d || '9')) || (a.seq || 0) - (b.seq || 0));
  return sorted.map((f) => {
    const n = plain(f.caseNo), y = validYear(digitsOnly(f.year));
    const small = n > 0 && n < SMALL_NO && !!y;
    const key = `${y}|${n}`;
    const clash = small && taken.has(key);
    if (small && !clash) taken.add(key);
    const opp = tidy(f.opponent);
    const court = bodies.find((b) => loose(b) === loose(opp)) || '';
    const party = !court && opp && loose(opp) !== loose('الحفظ') ? opp : '';
    return { f, workType: tidy(f.subject) || 'أخرى', court, party, ino: small && !clash ? n : '', iyr: small && !clash ? y : (y || ''), no: !small && n > 0 ? String(n) : '', year: y, clash: clash ? `${n}/${y}` : '', ofCase: caseFor(f, cases) };
  });
}

/** The work to save for one planned file; num = {ino, iyr} as finally typed (empty = no number). */
export function workFromFile(p, num = {}) {
  const f = p.f;
  const t = Date.parse(f.d);
  const notes = [p.party && `الطرف الآخر: ${p.party}`, f.last && `آخر ما تم في الحفظ: ${f.last}`, p.clash && `رقمه في شيت الحفظ كان ${p.clash} وبيتكرر في ملف تاني`].filter(Boolean).join(' — ');
  return {
    work: true, workType: p.workType, subject: '', court: p.court, cc: f.cc || '', lawyers: [], poa: f.poa || '', box: '', notes, closed: true, stepsDone: [],
    no: p.no, year: p.year || '', ...(+num.ino > 0 ? { ino: +num.ino, iyr: String(num.iyr) } : {}),
    ts: Number.isFinite(t) ? t : Date.now(), fromArchive: true,
  };
}
