// Internal serial number of an administrative work (عمل إداري): 1, 2, 3… that starts again every year,
// written like 37/2026. The office writes it on the physical folder so the files can be put away in order.
// Stored on the work as ino (the number) and iyr (the year it belongs to).
import { sessionsOf } from './cases.js';

/** «٣٧/٢٠٢٦» as plain digits — the screen turns them into Arabic digits. */
export const inoLabel = (c) => (c && +c.ino > 0 ? `${+c.ino}/${c.iyr || ''}`.replace(/\/$/, '') : '');

/** The year a work belongs to: the one stored, else the year it was registered. */
export const workYear = (c, fallback) => String(c?.iyr || (c?.ts ? new Date(c.ts).getFullYear() : fallback));

const numbered = (cases) => (cases || []).filter((c) => c.work && +c.ino > 0);

/** The next free number in a year (the biggest used + 1, so deleting a work never makes numbers shift). */
export function nextIno(cases, year, exceptId) {
  let m = 0;
  for (const c of numbered(cases)) if (String(c.iyr) === String(year) && c.id !== exceptId && +c.ino > m) m = +c.ino;
  return m + 1;
}

/** Is this number already used by another work in the same year. */
export const inoTaken = (cases, ino, year, exceptId) => numbered(cases).some((c) => String(c.iyr) === String(year) && +c.ino === +ino && c.id !== exceptId);

/**
 * Number the works that have no number yet, oldest first, each in the year it was registered, continuing after the
 * biggest number already in that year. Returns [{id, ino, iyr}].
 */
export function numberOld(cases, thisYear) {
  const todo = (cases || []).filter((c) => c.work && !(+c.ino > 0) && !c.pending).sort((a, b) => (a.ts || 0) - (b.ts || 0));
  const next = {};
  const out = [];
  for (const c of todo) {
    const y = workYear(c, thisYear);
    if (next[y] == null) next[y] = nextIno(cases, y);
    out.push({ id: c.id, ino: next[y]++, iyr: y });
  }
  return out;
}

/** The doc to save when the office approves a case a lawyer registered: a work gets its number now (the office is the only one who sees them all). */
export function approveCase(c, cases, thisYear, now = Date.now()) {
  const out = { ...c, pending: false, approvedAt: now };
  if (c.work && !(+c.ino > 0)) { out.iyr = String(thisYear); out.ino = nextIno(cases, thisYear, c.id); }
  return out;
}

// ---------------------------------------------------------------- typing the old numbers by hand
// The old administrative works already carry a number the office wrote on the folder. They are typed in, never given
// automatically (the automatic number is only for new works, and it continues after the biggest one typed in its year).

const enDigits = (s) => String(s ?? '').replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 1632).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 1776);
/** Only the digits of what was typed, Arabic-Indic digits included («٣٧» → «37»). */
export const digitsOnly = (s) => enDigits(s).replace(/\D/g, '');

/** A year to offer next to a typed number: the work's own, else the year it was filed (if it is a plain year), else its first session's. */
export function suggestYear(c, sessions = []) {
  const ok = (y) => (/^(19[5-9]|20\d)\d$/.test(String(y || '')) ? String(y) : '');
  const first = sessionsOf(sessions, c.id).filter((s) => s.d).map((s) => s.d).sort()[0];
  return ok(c.iyr) || ok(c.year) || ok(first ? first.slice(0, 4) : '');
}

/**
 * Check numbers typed by hand for several works at once. rows: [{id, ino, iyr}]; a row with no number is skipped.
 * A number may not be used by another work in the same year, nor typed twice in the list.
 * Returns {ok: [{id, ino, iyr}], bad: [{id, why}]}.
 */
export function checkTyped(cases, rows) {
  const ids = new Set(rows.map((r) => r.id));
  const used = new Map();
  for (const c of numbered(cases)) if (!ids.has(c.id)) used.set(`${c.iyr}|${+c.ino}`, c.id);
  const ok = []; const bad = [];
  for (const r of rows) {
    const n = +digitsOnly(r.ino); if (!(n > 0)) continue;
    const y = digitsOnly(r.iyr);
    if (!/^(19[5-9]|20\d)\d$/.test(y)) { bad.push({ id: r.id, why: 'اكتب السنة (٤ أرقام)' }); continue; }
    const k = `${y}|${n}`;
    if (used.has(k)) { bad.push({ id: r.id, why: used.get(k) && ids.has(used.get(k)) ? 'الرقم ده مكتوب مرتين في اللي كتبته' : 'الرقم ده متاخد لعمل تاني في نفس السنة' }); continue; }
    used.set(k, r.id); ok.push({ id: r.id, ino: n, iyr: y });
  }
  return { ok, bad };
}
