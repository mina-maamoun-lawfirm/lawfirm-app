import { test, expect } from 'vitest';
import { findDuplicates, aliasMap, aliasRows, mergeCompanyDocs, nameKey } from '../src/core/merge.js';
import { makeIndex } from '../src/core/lists.js';

test('companies that look the same are grouped; different ones are not', () => {
  const ents = [
    { id: 'o', name: 'المكتب', type: 'office' },
    { id: 'a', name: 'شركة بليكونى مصر لصناعة اغطية العبوات', type: 'company' },
    { id: 'b', name: 'بليكوني مصر لصناعة أغطية العبوات ش.م.م', type: 'company' },
    { id: 'c', name: 'شركة مسعود للصلب', type: 'company' },
    { id: 'd', name: 'شركة ف مسعود للصلب', type: 'company' },
    { id: 'e', name: 'شركة النور', type: 'company' },
    { id: 'f', name: 'شركة النيل', type: 'company' },
    { id: 'x', name: 'شركة قديمة', type: 'company', off: true },
  ];
  const g = findDuplicates(ents, 'o').map((x) => x.items.map((e) => e.id).sort().join());
  expect(g).toContain('a,b');
  expect(g).toContain('c,d');
  expect(g.join(' ')).not.toMatch(/e|f|x/);
});

test('people: same first three names, titles and hamza forms ignored', () => {
  const ents = [
    { id: '1', name: 'أحمد محمد حسين', type: 'person' },
    { id: '2', name: 'الأستاذ احمد محمد حسين محمد', type: 'person' },
    { id: '3', name: 'أحمد محمد علي', type: 'person' },
    { id: '4', name: 'بيشوي لطفي وليم', type: 'person' },
    { id: '5', name: 'بيشوى لطفى وليم', type: 'person' },
  ];
  const g = findDuplicates(ents).map((x) => x.items.map((e) => e.id).sort().join());
  expect(g).toEqual(expect.arrayContaining(['1,2', '4,5']));
  expect(g.join(' ')).not.toMatch(/3/);
  expect(nameKey('السيد/ أحمد', false)).toBe(nameKey('احمد', false));
});

test('a merged client counts on the one kept, through chains', () => {
  const ents = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B', mergedInto: 'a' }, { id: 'c', name: 'C', mergedInto: 'b' }];
  expect(aliasMap(ents)).toEqual({ b: 'a', c: 'a' });
  const rows = [{ id: 1, cc: 'c', o: 10 }, { id: 2, cc: 'a', o: 5 }, { id: 3, cc: 'z' }];
  expect(aliasRows(rows, aliasMap(ents)).map((r) => r.cc)).toEqual(['a', 'a', 'z']);
  expect(aliasRows(rows, {})).toBe(rows);
  const idx = makeIndex({ entities: ents });
  expect(idx.ent.c.name).toBe('A');
  expect(findDuplicates(ents)).toEqual([]);
});

test('company files join: kept values win, blanks filled, people and dates added', () => {
  const keep = { form: 'llc', reg: { no: '123', office: '' }, people: [{ cc: 'p1', role: 'manager' }], custom: [{ id: 'x' }] };
  const other = { form: 'sa', reg: { no: '999', office: 'الجيزة', last: '2022-01-01' }, people: [{ cc: 'p1', role: 'manager' }, { cc: 'p2', role: 'partner' }], custom: [{ id: 'y' }], address: 'مصر الجديدة' };
  const m = mergeCompanyDocs(keep, other, 'B', 'A');
  expect(m).toMatchObject({ form: 'llc', address: 'مصر الجديدة', reg: { no: '123', office: 'الجيزة', last: '2022-01-01' } });
  expect(m.people.map((p) => p.cc)).toEqual(['p1', 'p2']);
  expect(m.custom.map((p) => p.id)).toEqual(['x', 'y']);
});

test('spelling slips and a different ending still match the same brand', () => {
  const ents = [
    { id: 'a', name: 'شركة بليكونى مصر لصناعة اغطية العبوات', type: 'company' },
    { id: 'b', name: 'شركة بيلكونى مصر لصناعة اغطية الزجاجات (بليكونى مصر)', type: 'company' },
    { id: 'c', name: 'شركة النيل لصناعة اغطية العبوات', type: 'company' },
    { id: 'd', name: 'شركة كامبين ماركيتينج', type: 'company' },
    { id: 'e', name: 'شركة كيان ستوك', type: 'company' },
    { id: 'f', name: 'شركة مار السعودية للصناعات', type: 'company' },
    { id: 'g', name: 'شركة السعودية للصناعات الغذائية', type: 'company' },
  ];
  const g = findDuplicates(ents).map((x) => x.items.map((e) => e.id).sort().join());
  expect(g).toEqual(['a,b']);
});
