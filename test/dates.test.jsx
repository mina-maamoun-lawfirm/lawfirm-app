// @vitest-environment jsdom
import { test, expect } from 'vitest';
import { dmyToIso } from '../src/ui/kit.jsx';
import { fmtDate } from '../src/ui/format.js';
test('dates are day/month/year everywhere', () => {
  expect(fmtDate('2026-12-08')).toBe('٠٨/١٢/٢٠٢٦');
  expect(dmyToIso('8/12/2026')).toBe('2026-12-08');
  expect(dmyToIso('٢٠/١٢/٢٠٢٦')).toBe('2026-12-20');
  expect(dmyToIso('20-12-26')).toBe('2026-12-20');
  expect(dmyToIso('20122026')).toBe('2026-12-20');
  expect(dmyToIso('31/02/2026')).toBe(null);
  expect(dmyToIso('2026-12-20')).toBe(null);
});
