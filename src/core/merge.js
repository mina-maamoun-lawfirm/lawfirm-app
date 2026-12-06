// Duplicate clients (people and companies) and merging them.
// A merged client is not deleted: it stays in the lists with mergedInto = the one kept, so every old record that still
// points at it (money moves of closed years included) counts for the one kept, and its name stays findable.
import { loose } from './lists.js';
import { isCompany } from './archive.js';

const COMPANY_WORDS = /(^|\s)(شركه|شركة|ش\.?\s?م\.?\s?م|ذ\.?\s?م\.?\s?م|ش\.?\s?م\.?\s?ع|ش\.?\s?ذ\.?\s?م\.?\s?م|للتجاره|للتجارة|والتوزيع|والمقاولات|للمقاولات|للاستيراد|والتصدير|مصر|ايجيبت|egypt|co|ltd|llc|inc|company|group|جروب)(?=\s|$)/gi;
const PERSON_WORDS = /(^|\s)(الاستاذ|الأستاذ|استاذ|أستاذ|السيد|السيده|السيدة|د\.?|دكتور|المهندس|م\.|الحاج|الحاجه|الحاجة)(?=\s|$)/g;

/** A name reduced to what tells it apart: company or title words, spaces, hamza/ta-marbuta/ya forms and «ال» dropped. */
export function nameKey(name, company) {
  let s = String(name || '').replace(/[()«»"'.,،\-_/]/g, ' ');
  s = company ? s.replace(COMPANY_WORDS, ' ') : s.replace(PERSON_WORDS, ' ');
  return loose(s.split(/\s+/).map((w) => w.replace(/^ال(?=.{3})/, '')).join(' '));
}
const wordsOf = (name, company) => { let s = String(name || '').replace(/[()«»"'.,،\-_/]/g, ' '); s = company ? s.replace(COMPANY_WORDS, ' ') : s.replace(PERSON_WORDS, ' '); return s.split(/\s+/).map((w) => loose(w).replace(/^ال(?=.{3})/, '')).filter((w) => w.length > 1); };

/** How sure we are that two clients are the same (0 = not). */
function sameScore(a, b, company) {
  const ka = nameKey(a.name, company), kb = nameKey(b.name, company);
  if (!ka || !kb) return 0;
  if (ka === kb) return 3;
  if (company) {
    const [s, l] = ka.length <= kb.length ? [ka, kb] : [kb, ka];
    return s.length >= 6 && l.includes(s) ? 2 : 0;
  }
  // people: the same first three names (a fourth or a title can be missing on one of them)
  const wa = wordsOf(a.name, false), wb = wordsOf(b.name, false);
  if (wa.length >= 3 && wb.length >= 3 && wa.slice(0, 3).join(' ') === wb.slice(0, 3).join(' ')) return 2;
  return 0;
}

/** Groups of clients that look like the same one: [{company, items: [entity…]}]. Merged/stopped and the office are left out. */
export function findDuplicates(entities = [], officeCc) {
  const live = entities.filter((e) => e.id !== officeCc && e.type !== 'office' && !e.off && !e.mergedInto);
  const out = [];
  for (const company of [true, false]) {
    const list = live.filter((e) => !!isCompany(e) === company);
    const parent = new Map(list.map((e) => [e.id, e.id]));
    const root = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x; };
    // exact keys first (fast), then the looser match inside the same first letters
    const byKey = new Map();
    for (const e of list) { const k = nameKey(e.name, company); if (!k) continue; if (byKey.has(k)) parent.set(root(e.id), root(byKey.get(k))); else byKey.set(k, e.id); }
    // candidates to compare: companies sharing a distinctive word; people with the same first three names
    const buckets = new Map();
    const put = (k, e) => { const b = buckets.get(k); if (!b) buckets.set(k, [e]); else if (!b.includes(e)) b.push(e); };
    for (const e of list) {
      const w = wordsOf(e.name, company);
      if (company) { for (const x of w) if (x.length >= 3) put(x, e); } else if (w.length >= 3) put(w.slice(0, 3).join(' '), e);
    }
    for (const b of buckets.values()) {
      if (b.length > 400) continue;
      for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (sameScore(b[i], b[j], company)) parent.set(root(b[j].id), root(b[i].id));
    }
    const groups = new Map();
    for (const e of list) { const r = root(e.id); (groups.get(r) || groups.set(r, []).get(r)).push(e); }
    for (const items of groups.values()) if (items.length > 1) out.push({ company, items });
  }
  return out;
}

/** {mergedId: keptId}, following chains (a merged into b, b later into c → a → c). */
export function aliasMap(entities = []) {
  const into = {};
  for (const e of entities) if (e.mergedInto) into[e.id] = e.mergedInto;
  const out = {};
  for (const id in into) { let t = into[id], n = 0; while (into[t] && n++ < 20) t = into[t]; out[id] = t; }
  return out;
}

const rowsCache = new WeakMap();
/** Money moves with merged clients counted on the one kept (same array back when nothing was merged). */
export function aliasRows(rows, alias) {
  if (!rows || !alias || !Object.keys(alias).length) return rows;
  const hit = rowsCache.get(rows);
  if (hit && hit.alias === alias) return hit.v;
  const v = rows.map((r) => (r.cc && alias[r.cc] ? { ...r, cc: alias[r.cc] } : r));
  rowsCache.set(rows, { alias, v });
  return v;
}

/** One company file from two: what the kept one has stays; what it lacks comes from the other; people and dates add up. */
export function mergeCompanyDocs(keep, other, fromId, keepId) {
  if (!other) return keep || null;
  if (!keep) return { ...other };
  const out = { ...other, ...Object.fromEntries(Object.entries(keep).filter(([, v]) => v !== '' && v != null)) };
  for (const k of ['reg', 'ga']) out[k] = { ...(other[k] || {}), ...Object.fromEntries(Object.entries(keep[k] || {}).filter(([, v]) => v !== '' && v != null)) };
  const seen = new Set((keep.people || []).map((p) => `${p.cc === fromId ? keepId : p.cc}|${p.role}`));
  out.people = [...(keep.people || []), ...(other.people || []).filter((p) => !seen.has(`${p.cc === fromId ? keepId : p.cc}|${p.role}`))];
  const ids = new Set((keep.custom || []).map((x) => x.id));
  out.custom = [...(keep.custom || []), ...(other.custom || []).filter((x) => !ids.has(x.id))];
  return out;
}
