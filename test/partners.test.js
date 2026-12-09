import { test, expect } from 'vitest';
import { partnerSheet, partnerOf } from '../src/core/partners.js';

const p = { clients: ['a', 'b'], opts: { exp: { on: true }, fixed: { on: true, v: 1000 }, session: { on: true, v: 200 }, theirPct: { on: true, v: 10 }, ourPct: { on: true, v: 50 } },
  entries: [{ d: '2026-03-01', kind: 'pay', amt: 500 }, { d: '2026-03-02', kind: 'collected', amt: 4000 }, { d: '2025-12-01', kind: 'charge', amt: 100 }] };
const rows = [{ cc: 'a', d: '2026-02-01', o: 300 }, { cc: 'b', d: '2026-02-03', o: 200 }, { cc: 'x', d: '2026-02-03', o: 999 }, { cc: 'a', d: '2025-11-01', o: 50 }, { cc: 'g', d: '2026-02-10', i: 700 }];
const cases = [{ id: 'c1', cc: 'a', ts: Date.parse('2026-01-15') }, { id: 'c2', cc: 'b', ts: Date.parse('2025-06-01') }, { id: 'c3', cc: 'x', ts: Date.parse('2026-01-15') }];
const sessions = [{ caseId: 'c1', d: '2026-02-05', status: 'done', decision: 'تأجيل' }, { caseId: 'c2', d: '2026-02-06', status: 'done', decision: 'حكم' }, { caseId: 'c3', d: '2026-02-06', status: 'done', decision: 'حكم' }, { caseId: 'c1', d: '2026-03-05', status: 'upcoming' }];
const fees = [{ cc: 'a', pays: [{ d: '2026-02-20', amt: 3000 }] }];

test('a partner office account for a period', () => {
  const s = partnerSheet({ id: 'g', p, rows, cases, sessions, fees, from: '2026-01-01', to: '2026-12-31' });
  const L = Object.fromEntries(s.lines.map((x) => [x.k, x]));
  expect(L.exp.amt).toBe(500);
  expect(L.fixed).toMatchObject({ amt: 1000, count: 1 });
  expect(L.session).toMatchObject({ amt: 400, count: 2 });
  expect(L.theirPct.amt).toBe(-300);
  expect(L.ourPct.amt).toBe(2000);
  expect(L.own.amt).toBe(-700);
  expect(L.hand.amt).toBe(-500);
  // before the period: 50 expense + case c2 fixed 1000 + a 100 charge
  expect(s.prevDue).toBe(1150);
  expect(s.due).toBe(1150 + 500 + 1000 + 400 - 300 + 2000 - 700 - 500);
  expect(s.byClient.find((x) => x.cc === 'a')).toMatchObject({ exp: 300, cases: 1 });
});

test('only ticked options count, and which office a client belongs to', () => {
  const s = partnerSheet({ id: 'g', p: { clients: ['a'], opts: {} }, rows, cases, sessions, fees });
  expect(s.lines.map((x) => x.k)).toEqual(['own']);
  expect(partnerOf({ g: { clients: ['a'] } }, 'a')).toBe('g');
  expect(partnerOf({ g: { clients: ['a'] } }, 'z')).toBe('');
});

import { buildPartnerView, chunks, partnerEmail } from '../src/core/partners.js';
test('the partner copy holds only its clients, with names resolved', () => {
  const v = buildPartnerView({ id: 'g', p: { clients: ['a'] }, ent: { name: 'مكتب ج' }, entities: [{ id: 'a', name: 'أحمد' }, { id: 'x', name: 'غريب' }], holders: [{ id: 'h1', name: 'مينا' }], anas: [{ id: 'n1', name: 'رسوم' }],
    cases: [{ id: 'c1', cc: 'a', lawyers: ['h1'], notes: 'n' }, { id: 'c2', cc: 'x' }, { id: 'c3', cc: 'a', pending: true }],
    sessions: [{ id: 's1', caseId: 'c1', d: '2026-01-01', h: 'h1' }, { id: 's2', caseId: 'c2' }],
    rows: [{ id: 'r1', cc: 'a', d: '2026-01-01', o: 50, ana: 'n1', h: 'h1' }, { id: 'r2', cc: 'x', o: 9 }, { id: 'r3', cc: 'g', i: 100, d: '2026-01-02' }],
    poas: [{ id: 'p1', ccs: ['a', 'x'] }, { id: 'p2', ccs: ['x'] }], archive: [{ id: 'f1', cc: 'a' }, { id: 'f2', cc: 'x' }] });
  expect(v.meta.clients).toEqual([{ id: 'a', name: 'أحمد' }]);
  expect(v.parts.cases.map((c) => c.id)).toEqual(['c1']);
  expect(v.parts.cases[0].lawyers).toEqual(['مينا']);
  expect(v.parts.sessions.map((s) => [s.id, s.who])).toEqual([['s1', 'مينا']]);
  expect(v.parts.rows.map((r) => r.id)).toEqual(['r1', 'r3']);
  expect(v.parts.rows[0]).toEqual({ id: 'r1', d: '2026-01-01', cc: 'a', o: 50, an: 'رسوم', st: '' });
  expect(v.parts.poas.map((p) => p.id)).toEqual(['p1']);
  expect(v.parts.files.map((f) => f.id)).toEqual(['f1']);
  expect(chunks([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
  expect(chunks([])).toEqual([[]]);
  expect(partnerEmail('123456', 'd.app')).toBe('p123456@d.app');
});
