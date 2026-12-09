import { test, expect } from 'vitest';
import { legalReps, repLine, companyDues, warnDues, nextGa, markDone, companyIssues, companyWatch, companiesOfPerson, poasOf, endOfMonth, addMonths, redAt, regNext, regRenewals } from '../src/core/companies.js';

const T = '2026-12-02';
const P = (cc, role, extra = {}) => ({ id: cc + role, cc, role, rep: ['chair', 'md', 'manager', 'owner', 'gp'].includes(role), ...extra });
const nameOf = (id) => ({ a: 'طارق فوزى', b: 'سامح طارق', c: 'ساندرا طارق' }[id] || id);

test('month helpers', () => {
  expect(endOfMonth(2026, 12)).toBe('2026-12-31'); expect(endOfMonth(2026, 18)).toBe('2027-06-30'); expect(endOfMonth(2028, 2)).toBe('2028-02-29');
  expect(addMonths('2026-01-31', 1)).toBe('2026-02-28'); expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
  expect(redAt(60)).toBe(30); expect(redAt(10)).toBe(5); expect(redAt(180)).toBe(30);
});

test('the legal representative is whoever is a rep and in force today', () => {
  const co = { form: 'sa', people: [P('a', 'chair', { to: '2027-04-20' }), P('b', 'md', { rep: false }), P('c', 'member', { from: '2027-01-01' }), P('b', 'chair', { to: '2026-01-01' })] };
  expect(legalReps(co, T).map((p) => p.cc)).toEqual(['a']);
  expect(legalReps({ people: [] }, T)).toEqual([]);
});

test('the capacity sentence for one and for two representatives, and for a woman', () => {
  const one = { form: 'sa', people: [P('a', 'chair')] };
  expect(repLine('شركة النور', one, T, nameOf)).toBe('شركة النور (شركة مساهمة مصرية) ويمثلها قانونًا السيد/ طارق فوزى بصفته رئيس مجلس الإدارة');
  const two = { form: 'llc', people: [P('a', 'manager'), P('b', 'manager', { fem: true })] };
  expect(repLine('شركة س', two, T, nameOf)).toBe('شركة س (شركة ذات مسئولية محدودة) ويمثلها قانونًا كل من السيد/ طارق فوزى بصفته مدير والسيدة/ سامح طارق بصفتها مدير');
  expect(repLine('شركة س', { form: 'sa', people: [] }, T, nameOf)).toBe('');
  expect(repLine('س', { form: 'other', people: [P('a', 'owner')] }, T, nameOf)).toBe('س ويمثلها قانونًا السيد/ طارق فوزى بصفته مالك');
});

test('due dates: registry renewal, the board term grouped by date, the general assembly; colours by distance', () => {
  const co = { form: 'sa', fyEnd: 12, reg: { renew: '2026-12-20' }, people: [P('a', 'chair', { to: '2027-04-20' }), P('b', 'member', { to: '2027-04-20' }), P('c', 'member', { to: '2027-04-20' })], ga: { last: '2026-05-10' } };
  const d = companyDues(co, T);
  expect(d.map((x) => x.key)).toEqual(['reg', 'term-board-2027-04-20', 'ga']);
  expect(d[0]).toMatchObject({ days: 18, level: 'red' });
  expect(d[2]).toMatchObject({ date: '2027-06-30' }); // the assembly of 10/05/2026 was for 2025; 2026 still needs its own
  expect(d[1].label).toContain('3 أعضاء'); expect(d[1].level).toBe('calm');
  expect(warnDues(co, T).map((x) => x.key)).toEqual(['reg']);
});

test('general assembly: needs the year-end month; one held after the year ended covers that year', () => {
  expect(nextGa({ form: 'sa' }, T)).toBe(null); expect(nextGa({ form: 'llc', fyEnd: 12 }, T)).toBe(null);
  expect(nextGa({ form: 'sa', fyEnd: 12 }, T)).toEqual({ year: 2025, date: '2026-06-30' }); // nothing recorded: the last ended year is late
  expect(nextGa({ form: 'sa', fyEnd: 12, ga: { last: '2026-04-01' } }, T)).toEqual({ year: 2026, date: '2027-06-30' });
  expect(nextGa({ form: 'sa', fyEnd: 6, ga: { last: '2026-09-01' } }, T)).toEqual({ year: 2027, date: '2027-12-31' });
});

test('a board whose members all ended is one late reminder; an ended member beside an active one is only history', () => {
  const ended = { form: 'sa', people: [P('a', 'chair', { to: '2026-09-01' }), P('b', 'member', { to: '2026-09-01' })] };
  expect(companyDues(ended, T).map((x) => [x.key, x.level])).toEqual([['term-board-ended', 'late']]);
  const mixed = { form: 'sa', people: [P('a', 'chair', { to: '2026-09-01' }), P('b', 'chair', { to: '2029-09-01' })] };
  expect(companyDues(mixed, T).map((x) => x.date)).toEqual(['2029-09-01']);
});

test('custom dues: own lead time, done closes a one-off and moves a repeating one', () => {
  const co = { custom: [{ id: '1', title: 'إقرار القيمة المضافة', date: '2026-12-08', repeat: 'monthly', lead: 10 }, { id: '2', title: 'رخصة', date: '2027-03-01' }, { id: '3', title: 'قديم', date: '2026-01-01', done: true }] };
  const d = companyDues(co, T);
  expect(d.map((x) => x.label)).toEqual(['إقرار القيمة المضافة', 'رخصة']);
  expect(d[0]).toMatchObject({ days: 6, level: 'amber' }); // 6 days of a 10-day lead: red from 5
  expect(markDone(co.custom[0], T)).toMatchObject({ date: '2027-01-08', lastDone: T });
  expect(markDone(co.custom[1], T)).toMatchObject({ done: true });
  expect(markDone({ date: '2026-09-15', repeat: 'quarterly' }, T).date).toBe('2026-12-15');
});

test('issues: no representative is red when there are running cases or powers of attorney; powers of attorney from a person whose capacity ended', () => {
  const ent = { id: 'k', name: 'شركة النور للصناعات' };
  const cases = [{ id: 'c1', cc: 'k' }, { id: 'c2', cc: 'k', closed: true }];
  expect(companyIssues(ent, null, { cases, today: T })).toMatchObject([{ k: 'nofile', level: 'amber' }]);
  expect(companyIssues(ent, null, { cases: [], today: T })).toEqual([]);
  expect(companyIssues(ent, { form: 'sa', people: [] }, { cases, today: T })[0]).toMatchObject({ k: 'norep', level: 'red' });
  expect(companyIssues(ent, { form: 'sa', people: [] }, { cases: [], today: T })[0]).toMatchObject({ k: 'norep', level: 'amber' });
  const co = { form: 'sa', people: [P('a', 'chair', { to: '2026-06-01' }), P('b', 'chair')] };
  const poas = [{ id: 'p1', seq: 7, no: '1234', year: '2024', status: 'ساري', ccs: ['a'], onBehalf: 'شركة النور للصناعات' }, { id: 'p2', status: 'ساري', ccs: ['b'], onBehalf: 'شركة النور للصناعات' }];
  const out = companyIssues(ent, co, { cases: [], poas, today: T, nameOf });
  expect(out).toHaveLength(1); expect(out[0]).toMatchObject({ k: 'repended', level: 'red' }); expect(out[0].text).toContain('طارق فوزى'); expect(out[0].text).toContain('2026-06-01');
});

test('no warning about partners shares (the share is not kept)', () => {
  const ent = { id: 'k', name: 'شركة س' };
  const co = { form: 'llc', people: [P('a', 'manager'), P('a', 'partner', { share: 60 }), P('b', 'partner', { share: 30 })] };
  expect(companyIssues(ent, co, { today: T }).some((i) => i.k === 'shares')).toBe(false);
});

test('powers of attorney of a company: linked by id or issued on its behalf by name', () => {
  const ent = { id: 'k', name: 'شركة النور للصناعات' };
  const poas = [{ id: '1', ccs: ['k'] }, { id: '2', ccs: ['a'], onBehalf: 'شركة النور للصناعات' }, { id: '3', ccs: ['a'], onBehalf: 'شركة أخرى للتجارة' }, { id: '4', ccs: ['a'], pending: true, onBehalf: 'شركة النور للصناعات' }];
  expect(poasOf(ent, poas).map((p) => p.id)).toEqual(['1', '2']);
});

test('the watch list and the badge count; companies of a person', () => {
  const ents = [{ id: 'k1', name: 'شركة أ' }, { id: 'k2', name: 'شركة ب' }, { id: 'k3', name: 'شركة ج' }, { id: 'x', type: 'office', name: 'المكتب' }];
  const companies = { k1: { form: 'sa', reg: { renew: '2026-12-10' }, people: [P('a', 'chair')] }, k2: { form: 'sa', people: [] } };
  const cases = [{ id: 'c', cc: 'k3' }];
  const w = companyWatch(ents, companies, { cases, today: T, nameOf });
  expect(w.rows.map((r) => r.ent.id)).toEqual(['k1', 'k2', 'k3']); // k2 has a file with nobody in it (amber), k3 has a case and no file (amber)
  expect(w.rows.find((r) => r.ent.id === 'k1').dues[0].key).toBe('reg');
  expect(w.rows.find((r) => r.ent.id === 'k3').issues[0].k).toBe('nofile');
  expect(w.count).toBe(1); // only the renewal of k1: amber notes are listed but not counted
  expect(companiesOfPerson('a', companies, T)).toEqual([{ id: 'k1', role: 'chair', active: true, rep: true }]);
});

test('the commercial register is due 5 years after its last renewal', () => {
  expect(regNext({ reg: { last: '2022-03-15' } })).toBe('2027-03-14');
  expect(regNext({ reg: { last: '2024-02-29' } })).toBe('2029-02-27');
  expect(regNext({ reg: { renew: '2026-09-01' } })).toBe('2026-09-01'); // an older hand-typed next date still counts
  expect(regNext({ reg: { last: '2022-03-15', renew: '2026-09-01' } })).toBe('2027-03-14');
  expect(regNext({})).toBe('');
  const due = companyDues({ reg: { last: '2021-12-20' }, people: [] }, '2026-12-06').find((d) => d.key === 'reg');
  expect(due).toMatchObject({ date: '2026-12-19', days: 13 });
});

test('renewals counted every 5 years less a day from the registration date', () => {
  // registered 2011-05-10: renew by 2016-05-09, 2021-05-09, 2026-05-09, 2031-05-09…
  // none marked renewed: the latest one that fell due stays (late) until «اتجدد»
  expect(regNext({ reg: { date: '2011-05-10' } }, '2026-12-09')).toBe('2026-05-09');
  expect(regNext({ reg: { date: '2011-05-10' } }, '2026-03-01')).toBe('2021-05-09');
  expect(regNext({ reg: { date: '2024-05-10' } }, '2026-12-09')).toBe('2029-05-09');
  expect(regNext({ reg: { date: '2011-05-10', done: '2026-05-09' } }, '2026-12-09')).toBe('2031-05-09');
  // a marked one moves on; an unmarked one after it stays late however long
  expect(regNext({ reg: { date: '2011-05-10', done: '2016-05-09' } }, '2026-12-09')).toBe('2021-05-09');
  expect(regNext({ reg: { date: '2011-10-01', done: '2026-09-30' } }, '2026-12-09')).toBe('2031-09-30');
  // the registration date wins over an old «last renewal»
  expect(regNext({ reg: { date: '2011-05-10', last: '2019-01-01', done: '2026-05-09' } }, '2026-12-09')).toBe('2031-05-09');
  expect(regRenewals('2011-05-10', '2026-12-09')).toEqual(['2016-05-09', '2021-05-09', '2026-05-09', '2031-05-09']);
  // registered on 1 March: the day before is the end of February
  expect(regRenewals('2020-03-01', '2025-03-01')).toEqual(['2025-02-28', '2030-02-28']);
  // its own alert lead
  expect(companyDues({ reg: { date: '2011-05-10', lead: 120 }, people: [] }, '2026-12-09').find((d) => d.key === 'reg').lead).toBe(120);
});

test('a company sees the POAs issued on its behalf, under a merged or older spelling too', () => {
  const ent = { id: 'k', name: 'شركة بليكوني مصر', aka: ['بيلكونى مصر ش.م.م'] };
  const poas = [{ id: 1, ccs: ['k'] }, { id: 2, ccs: ['p'], onBehalf: 'شركة بليكونى مصر' }, { id: 3, ccs: ['p'], onBehalf: 'بيلكونى مصر ش.م.م' }, { id: 4, ccs: ['p'], onBehalf: 'شركة النصر للمقاولات' }];
  expect(poasOf(ent, poas).map((p) => p.id)).toEqual([1, 2, 3]);
});
