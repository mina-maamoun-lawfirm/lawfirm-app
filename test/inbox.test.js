import { test, expect } from 'vitest';
import { inboxId, staleIds, ago, newDecisions, decisionMarks } from '../src/core/inbox.js';

test('ids are safe and the same everywhere', () => {
  expect(inboxId('req', 'a/b c.d')).toBe('req_a_b_c_d');
  expect(inboxId('tax', 'vat2026-4')).toBe(inboxId('tax', 'vat2026-4'));
});
test('old ones cleared: read after 60 days, any after 120', () => {
  const now = Date.UTC(2026, 11, 11), d = 864e5;
  const items = [{ id: 'a', at: now - 61 * d, read: true }, { id: 'b', at: now - 61 * d }, { id: 'c', at: now - 121 * d }, { id: 'd', at: now - d, read: true }];
  expect(staleIds(items, now)).toEqual(['a', 'c']);
});
test('«من قد إيه»', () => {
  const now = new Date(2026, 11, 11, 12, 0).getTime();
  expect(ago(now - 20e3, now)).toBe('دلوقتي');
  expect(ago(now - 5 * 60e3, now)).toBe('من ٥ دقايق');
  expect(ago(now - 2 * 36e5, now)).toBe('من ساعتين');
  expect(ago(new Date(2026, 11, 10, 9).getTime(), now)).toBe('امبارح');
  expect(ago(new Date(2026, 10, 1).getTime(), now)).toBe('٠١/١١/٢٠٢٦');
});
test('new decisions since last time (nothing the first time)', () => {
  const s1 = [{ id: 'x', decision: 'تأجيل' }, { id: 'y' }];
  expect(newDecisions(null, s1)).toEqual([]);
  const seen = decisionMarks(s1);
  expect(newDecisions(seen, s1)).toEqual([]);
  const s2 = [{ id: 'x', decision: 'حكم' }, { id: 'y', decision: 'تأجيل' }];
  expect(newDecisions(seen, s2).map((r) => r.s.id)).toEqual(['x', 'y']);
});
import { groupByKind, KINDS } from '../src/core/inbox.js';
test('grouped by kind: new first, then latest', () => {
  const g = groupByKind([{ k: 'tax', at: 5, read: true }, { k: 'req', at: 1 }, { k: 'tax', at: 9, read: true }, { k: 'co', at: 3 }]);
  expect(g.map((x) => [x.k, x.items.length, x.unread])).toEqual([['co', 1, 1], ['req', 1, 1], ['tax', 2, 0]]);
  for (const list of Object.values(KINDS)) for (const k of list) expect(k[3]).toMatch(/^#[0-9a-fA-F]{6}$/);
});
