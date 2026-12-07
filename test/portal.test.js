import { describe, it, expect } from 'vitest';
import { buildReminders, signatures, changedCases } from '../src/client/reminders.js';
import { buildCases, buildFees, heldDecisions, isHeld, fingerprint, plainDecision, NEUTRAL, clientEmail, genClientPassword, loginMessage } from '../src/core/portal.js';

const T = '2026-12-10';
const ent = { id: 'e1', name: 'أحمد علي', type: 'person' };
const co = { id: 'e2', name: 'شركة النور', type: 'company' };
const settings = { office: { name: 'مكتب مينا', phone: '0100', address: 'مصر الجديدة' } };
const c1 = { id: 'c1', cc: 'e1', no: '123', year: '2026', kind: 'مدني', court: 'محكمة مصر الجديدة', circuit: '5', clientRole: 'مدعى عليه', opponent: 'خالد', portal: true, notes: 'ملاحظة سرية', poa: '77', box: 'B1' };
const s = (extra) => ({ caseId: 'c1', d: '2026-11-01', court: 'محكمة مصر الجديدة', circuit: '5', note: 'رأي داخلي', ...extra });
const build = (o = {}) => buildCases({ ent, cases: [c1], sessions: [], settings, today: T, ...o });

describe('client portal: what a client can see', () => {
  it('shows only the client\'s own cases that the office marked visible, never a work or a pending case', () => {
    const cases = [c1, { ...c1, id: 'c2', portal: false }, { ...c1, id: 'c3', cc: 'e9' }, { ...c1, id: 'c4', work: true }, { ...c1, id: 'c5', pending: true }];
    expect(build({ cases }).cases.map((x) => x.id)).toEqual(['c1']);
  });

  it('never carries internal fields', () => {
    const out = JSON.stringify(build({ sessions: [s({ status: 'done', decision: 'تأجيل للمذكرات' })] }));
    for (const secret of ['ملاحظة سرية', 'رأي داخلي', '"poa"', '"box"', '"notes"', '"note"']) expect(out).not.toContain(secret);
  });

  it('puts the next session first and states it plainly; the past ones read as plain sentences', () => {
    const sessions = [
      s({ d: '2026-11-01', status: 'done', decision: 'تأجيل للمذكرات' }),
      s({ d: '2026-12-20', status: 'upcoming', circuit: '7' }),
    ];
    const v = build({ sessions }).cases[0];
    expect(v.next).toEqual({ d: '2026-12-20', circuit: '7', court: 'محكمة مصر الجديدة' });
    expect(v.history[0].text).toBe('تأجلت الدعوى لتقديم المذكرات');
    expect(v.title).toBe('123 لسنة 2026 مدني');
    expect(v.role).toBe('مدعى عليه');
  });

  it('holds bad news until the office publishes it, and the case status does not give it away', () => {
    for (const decision of ['حكم', 'شطب', 'وقف']) {
      const sess = s({ status: 'done', decision, judgment: decision === 'حكم' ? { outcome: 'x' } : null });
      expect(isHeld(sess)).toBe(true);
      const v = build({ sessions: [sess] }).cases[0];
      expect(v.history[0]).toMatchObject({ text: NEUTRAL, neutral: true });
      expect(v.status).toBe('open');
      expect(v.statusText).toBe('المكتب سيتواصل معك بآخر المستجدات');
      expect(JSON.stringify(v)).not.toContain(decision === 'حكم' ? 'صدر' : 'مشطوبة');
    }
  });

  it('a held decision shows after the office publishes it, and any decision can be hidden', () => {
    const pub = s({ status: 'done', decision: 'حكم', judgment: { outcome: 'x' }, pub: true });
    expect(isHeld(pub)).toBe(false);
    const v = build({ sessions: [pub] }).cases[0];
    expect(v.status).toBe('judged');
    expect(v.history[0].text).toBe('صدر حكم في الدعوى');
    const hid = s({ status: 'done', decision: 'تأجيل للاطلاع', pub: false });
    expect(isHeld(hid)).toBe(true);
    expect(build({ sessions: [hid] }).cases[0].history[0].neutral).toBe(true);
  });

  it('lists the decisions waiting for the lawyer to publish (not the hidden ones)', () => {
    const sessions = [s({ id: 's1', status: 'done', decision: 'حكم' }), s({ id: 's2', d: '2026-11-05', status: 'done', decision: 'شطب', pub: false }), s({ id: 's3', d: '2026-11-06', status: 'done', decision: 'تأجيل للاطلاع' }), s({ id: 's4', caseId: 'c9', status: 'done', decision: 'حكم' })];
    expect(heldDecisions(ent, [c1], sessions).map((x) => x.s.id)).toEqual(['s1']);
  });

  it('a session whose date passed without a decision is shown neutrally', () => {
    const v = build({ sessions: [s({ d: '2026-12-05', status: 'upcoming' })] }).cases[0];
    expect(v.next).toBeNull();
    expect(v.history[0]).toMatchObject({ d: '2026-12-05', neutral: true });
  });

  it('unknown decisions are shown as the office wrote them', () => {
    expect(plainDecision('قرار خاص')).toBe('قرار خاص');
    expect(plainDecision('')).toBe('');
  });

  it('a company gets its due dates; a person does not', () => {
    const company = { form: 'llc', people: [], reg: { renew: '2027-01-15' }, tax: {}, custom: [{ id: 'k1', title: 'إقرار القيمة المضافة', date: '2026-12-25', lead: 10 }] };
    const a = buildCases({ ent: co, cases: [], sessions: [], company, settings, today: T });
    expect(a.type).toBe('company');
    expect(a.dues.map((x) => x.label)).toEqual(['إقرار القيمة المضافة', 'تجديد السجل التجاري']);
    expect(a.dues[0]).toMatchObject({ date: '2026-12-25' });
    expect(buildCases({ ent, cases: [], sessions: [], company, settings, today: T }).dues).toEqual([]);
    expect(a.office).toEqual({ name: 'مكتب مينا', phone: '0100', address: 'مصر الجديدة' });
  });
});

describe('client portal: the money part', () => {
  const fee = { id: 'f1', cc: 'e1', type: 'net', amt: 10000, d: '2026-10-01', case: '123 لسنة 2026', pays: [{ d: '2026-11-01', amt: 4000 }], inst: [{ d: '2026-12-20', amt: 3000 }, { d: '2027-01-20', amt: 3000 }] };
  const f = (extra, list) => buildFees({ ent, fees: list || [{ ...fee, ...extra }], rows: [], dirIsCase: () => false, today: T });

  it('agreed, paid, remaining and the next instalment', () => {
    expect(f()[0]).toMatchObject({ label: '123 لسنة 2026', agreed: 10000, paid: 4000, rem: 6000, state: 'part', next: { d: '2027-01-20', amt: 3000 } });
    expect(f()[0].inst.map((x) => x.covered)).toEqual([true, false]);
    expect(f()[0].pays).toEqual([{ d: '2026-11-01', amt: 4000 }]);
  });

  it('settled, nothing paid, and overpaid read differently', () => {
    expect(f({ pays: [{ d: '2026-11-01', amt: 10000 }] })[0].state).toBe('done');
    expect(f({ pays: [] })[0].state).toBe('none');
    expect(f({ pays: [{ d: '2026-11-01', amt: 12000 }] })[0]).toMatchObject({ state: 'over', rem: -2000 });
  });

  it('shows only this client\'s fees and never the office\'s internal status text', () => {
    const list = [{ ...fee }, { ...fee, id: 'f2', cc: 'e9' }];
    expect(f(null, list)).toHaveLength(1);
    expect(JSON.stringify(f())).not.toContain('تداخل');
  });
});

describe('client portal: helpers', () => {
  it('fingerprint changes when the content changes and not otherwise', () => {
    const a = build(), b = build();
    expect(fingerprint(a)).toBe(fingerprint(b));
    expect(fingerprint(a)).not.toBe(fingerprint(build({ sessions: [s({ status: 'upcoming', d: '2026-12-30' })] })));
  });

  it('login code becomes an e-mail, passwords are readable, the message carries both', () => {
    expect(clientEmail(' 123456 ', 'clients.x.app')).toBe('123456@clients.x.app');
    expect(genClientPassword()).toMatch(/^[a-z2-9]{8}$/);
    const m = loginMessage({ name: 'أحمد', code: '123456', password: 'abc234', office: 'مكتب مينا', link: 'https://x/y.apk' });
    expect(m).toContain('123456'); expect(m).toContain('abc234'); expect(m).toContain('https://x/y.apk');
  });
});

describe('client app reminders', () => {
  const data = {
    cases: [{ id: 'c1', title: '123 لسنة 2026', court: 'محكمة مصر الجديدة', status: 'open', next: { d: '2026-12-20', circuit: '5', court: 'محكمة مصر الجديدة' }, history: [{ d: '2026-11-01', text: 'تأجلت الدعوى لتقديم المذكرات' }] }],
    fees: [{ label: 'أتعاب', rem: 6000, next: { d: '2027-01-20', amt: 3000 } }],
    dues: [{ label: 'تجديد السجل التجاري', date: '2027-01-15', level: 'calm' }],
  };
  const NOW = new Date(2026, 11, 10, 9, 0, 0);

  it('reminds the day before at 6 pm and on the day at 8 am, before instalments and company dates', () => {
    const r = buildReminders(data, NOW);
    expect(r.map((x) => x.title)).toEqual(['تذكير بجلسة غدًا', 'جلسة اليوم', 'موعد قريب للشركة', 'موعد غدًا', 'قسط مستحق غدًا']);
    expect(r[0].schedule.at).toEqual(new Date(2026, 11, 19, 18, 0, 0));
    expect(r[1].schedule.at).toEqual(new Date(2026, 11, 20, 8, 0, 0));
    expect(new Set(r.map((x) => x.id)).size).toBe(r.length);
  });

  it('skips what is already past and what is paid', () => {
    const r = buildReminders({ ...data, fees: [{ label: 'x', rem: 0, next: { d: '2027-01-20', amt: 1 } }] }, new Date(2026, 11, 20, 12, 0, 0));
    expect(r.map((x) => x.title)).toEqual(['موعد قريب للشركة', 'موعد غدًا']);
  });

  it('announces only what changed since the phone last saw the copy, never on the first visit', () => {
    expect(changedCases(null, data)).toEqual([]);
    const seen = signatures(data);
    expect(changedCases(seen, data)).toEqual([]);
    const later = { ...data, cases: [{ ...data.cases[0], history: [{ d: '2026-12-01', text: 'حُجزت الدعوى للحكم' }, ...data.cases[0].history] }] };
    expect(changedCases(seen, later)).toMatchObject([{ what: 'حُجزت الدعوى للحكم' }]);
    const moved = { ...data, cases: [{ ...data.cases[0], next: { d: '2027-02-01', circuit: '5' } }] };
    expect(changedCases(seen, moved)[0].what).toBe('تم تحديد موعد الجلسة القادمة');
    expect(changedCases(seen, { ...data, cases: [...data.cases, { id: 'c2', title: 'جديدة', history: [] }] })[0].what).toBe('أُضيفت قضية إلى حسابك');
  });
});
