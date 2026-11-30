// @vitest-environment jsdom
import { test, expect } from 'vitest';
import { loadDict, tr } from '../src/ui/i18n.jsx';
import dict from '../src/i18n/en.json';
loadDict(dict);
test('translates UI text, patterns, dates, digits; leaves data', () => {
  expect(tr('الإعدادات')).toBe('Settings');
  expect(tr(' الكود غلط (باقي ٣ محاولات) ')).toBe(' Wrong code (3 tries left) ');
  expect(tr('نوفمبر 2026')).toBe('November 2026');
  expect(tr('الإثنين ٣٠ نوفمبر')).toBe('Monday 30 November');
  expect(tr('مواعيد الطعن')).toBe('Appeal deadlines');
  expect(tr('١٢٬٥٠٠')).toBe('12,500');
  expect(tr('شركة مسعود ستيل')).toBe('شركة مسعود ستيل');
});
