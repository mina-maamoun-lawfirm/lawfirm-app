import { test, expect } from 'vitest';
import { mamaSummary } from '../src/core/mama.js';

test('family book: pension taken off, net split by thirds, transfers', () => {
  const rows = [
    { d: '2026-07-07', c: 'مستشفى', a: 12000, p: 'مينا مأمون' },
    { d: '2026-08-01', c: 'معاش ماما', a: 3000, p: 'عادل مأمون' },
    { d: '2026-08-19', c: 'إقامة في الدار', a: 9000, p: 'عادل مأمون' },
    { d: '2026-08-20', c: 'أدويه', a: 500 },
  ];
  const s = mamaSummary(rows);
  expect(s).toMatchObject({ exp: 21500, pension: 3000, net: 18500, base: 18000, missing: { n: 1, net: 500 } });
  const P = Object.fromEntries(s.people.map((x) => [x.name, x]));
  expect(P['مينا مأمون']).toMatchObject({ paid: 12000, due: 6000, diff: 6000 });
  expect(P['عادل مأمون']).toMatchObject({ paid: 6000, diff: 0 });
  expect(P['نادر مأمون']).toMatchObject({ paid: 0, diff: -6000 });
  expect(s.transfers).toEqual([{ from: 'نادر مأمون', to: 'مينا مأمون', amt: 6000 }]);
  expect(s.months.map((m) => [m.ym, m.net])).toEqual([['2026-07', 12000], ['2026-08', 6500]]);
  expect(s.shareSum).toBe(1);
});
