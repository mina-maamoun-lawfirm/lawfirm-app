// Internal serial number of an administrative work (عمل إداري): 1, 2, 3… that starts again every year,
// written like 37/2026. The office writes it on the physical folder so the files can be put away in order.
// Stored on the work as ino (the number) and iyr (the year it belongs to).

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
