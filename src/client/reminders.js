// What the phone reminds a client of (pure): the day before a session at 6 pm and on the day at 8 am,
// the day before an instalment, and a week / a day before a company due date. Scheduled on the phone itself.
const pad = (n) => String(n).padStart(2, '0');
const at = (d, back, hh) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd - back, hh, 0, 0); };
const hash = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return (h >>> 0) % 2000000000 + 1; };
const AR = (v) => String(v).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const money = (v) => AR(Math.round(v).toLocaleString('en-US'));

export function buildReminders(data, now = new Date()) {
  const out = [];
  const add = (key, when, title, body, go) => { if (when > now) out.push({ id: hash(key), title, body, schedule: { at: when, allowWhileIdle: true }, extra: { go } }); };
  for (const c of data?.cases || []) {
    if (!c.next?.d) continue;
    const where = [c.next.court || c.court, c.next.circuit && `دائرة ${AR(c.next.circuit)}`].filter(Boolean).join(' · ');
    add(`s1|${c.id}|${c.next.d}`, at(c.next.d, 1, 18), 'تذكير بجلسة غدًا', `${c.title}${where ? ' — ' + where : ''}`, { case: c.id });
    add(`s0|${c.id}|${c.next.d}`, at(c.next.d, 0, 8), 'جلسة اليوم', `${c.title}${where ? ' — ' + where : ''}`, { case: c.id });
  }
  for (const f of data?.fees || []) {
    if (!f.next?.d || !(f.rem > 0)) continue;
    add(`f1|${f.label}|${f.next.d}`, at(f.next.d, 1, 10), 'قسط مستحق غدًا', `${f.label}: ${money(f.next.amt)} ج.م`, { tab: 'money' });
  }
  for (const x of data?.dues || []) {
    add(`d7|${x.label}|${x.date}`, at(x.date, 7, 10), 'موعد قريب للشركة', `${x.label} بعد أسبوع`, { tab: 'co' });
    add(`d1|${x.label}|${x.date}`, at(x.date, 1, 10), 'موعد غدًا', x.label, { tab: 'co' });
  }
  return out.sort((a, b) => a.schedule.at - b.schedule.at).slice(0, 60);
}

/** What the client has read of each case: changes whenever there is something new (a decision, a new date, a new status). */
export function signatures(data) {
  const o = {};
  for (const c of data?.cases || []) { const l = (c.history || [])[0] || {}; o[c.id] = [c.status || '', c.next?.d || '', l.d || '', l.text || '', (c.history || []).length]; }
  return o;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Cases that changed since last time: [{c, what}]. `seen` null = first time on this phone (nothing to announce). */
export function changedCases(seen, data) {
  if (!seen) return [];
  const now = signatures(data), out = [];
  for (const c of data?.cases || []) {
    const was = seen[c.id], is = now[c.id];
    if (!was) out.push({ c, what: 'أُضيفت قضية إلى حسابك' });
    else if (!same(was, is)) {
      const sessionChanged = !same(was.slice(2), is.slice(2));
      out.push({ c, what: sessionChanged && c.history?.[0]?.text ? c.history[0].text : was[1] !== is[1] && c.next ? 'تم تحديد موعد الجلسة القادمة' : 'تحديث في بيانات القضية' });
    }
  }
  return out;
}

const dayOf = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
/**
 * What the notification center keeps for the client (the phone already shows these at their time): sessions today and
 * tomorrow, an instalment due tomorrow or today, a company date within a week. [{kind, id, t, b, go}]
 */
export function centerItems(data, now = new Date()) {
  const t = dayOf(now), tm = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const wk = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
  const out = [];
  for (const c of data?.cases || []) {
    const d = c.next?.d; if (d !== t && d !== tm) continue;
    const where = [c.next.court || c.court, c.next.circuit && `دائرة ${AR(c.next.circuit)}`].filter(Boolean).join(' · ');
    out.push({ kind: 'sess', id: `${c.id}|${d}`, t: d === t ? `جلسة اليوم: ${c.title}` : `جلسة غدًا: ${c.title}`, b: where, go: { case: c.id } });
  }
  for (const f of data?.fees || []) {
    const d = f.next?.d; if (!(f.rem > 0) || (d !== t && d !== tm)) continue;
    out.push({ kind: 'pay', id: `${f.label}|${d}`, t: d === t ? 'قسط مستحق اليوم' : 'قسط مستحق غدًا', b: `${f.label}: ${money(f.next.amt)} ج.م`, go: { tab: 'money' } });
  }
  for (const x of data?.dues || []) {
    if (!x.date || x.date < t || x.date > wk) continue;
    out.push({ kind: 'due', id: `${x.label}|${x.date}`, t: `موعد للشركة: ${x.label}`, b: AR(x.date.split('-').reverse().join('/')), go: { tab: 'co' } });
  }
  return out;
}
