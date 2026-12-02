import { describe, it, expect } from 'vitest';
import { emptyPaper, officesOf, paperLevel, sortPapers, paperWatch, levelText, paperTag, bailiffOpts } from '../src/core/bailiffs.js';

const T = '2026-12-10';
// handed 9 days before T, so the 20-day light stays off unless a test turns it on
const p = (extra = {}) => ({ ...emptyPaper('case', '2026-12-01'), session: '2026-12-20', ...extra });

describe('bailiffs paper', () => {
  it('a new paper is a case\'s unless it is a warning, and nothing is chosen yet', () => {
    expect(emptyPaper('warn', '2026-12-01')).toMatchObject({ kind: 'warn', got: false, status: '', session: '' });
    expect(emptyPaper('x').kind).toBe('case');
  });

  it('offices of a court come from the settings, matched loosely, none when the court is unknown', () => {
    const courts = [{ id: 'c1', name: 'محكمة مصر الجديدة', bailiffs: [{ id: 'b1', name: 'محضرين النزهة' }, { id: 'b2', name: 'محضرين مصر الجديدة' }, { id: 'b3', name: '' }] }, { id: 'c2', name: 'محكمة الجيزة', circuits: [] }];
    expect(officesOf(courts, 'محكمة مصر الجديدة')).toEqual(['محضرين النزهة', 'محضرين مصر الجديدة']);
    expect(officesOf(courts, 'محكمة الجيزة')).toEqual([]);
    expect(officesOf(courts, 'محكمة تانية')).toEqual([]);
  });

  it('lights up 3 days before the session, red at a day, late after it; calm before and when it is back', () => {
    expect(paperLevel(p({ session: '2026-12-14' }), T).level).toBe('');
    expect(paperLevel(p({ session: '2026-12-13' }), T)).toMatchObject({ level: 'amber', days: 3, why: 'session' });
    expect(paperLevel(p({ session: '2026-12-11' }), T).level).toBe('red');
    expect(paperLevel(p({ session: '2026-12-10' }), T).level).toBe('red');
    expect(paperLevel(p({ session: '2026-12-08' }), T)).toMatchObject({ level: 'late', days: -2 });
    expect(paperLevel(p({ session: '2026-12-11', got: true }), T).level).toBe('');
    expect(paperLevel(p({ session: '2026-12-14' }), T, { lead: 5 }).level).toBe('amber');
  });

  it('a warning or a case with no session date stays calm while it is fresh', () => {
    expect(paperLevel(emptyPaper('warn', '2026-12-01'), T).level).toBe('');
    expect(paperLevel(p({ session: '' }), T).level).toBe('');
  });

  it('a paper still out for 20 days lights up, a case or a warning, even with a far session or none', () => {
    const W = '2026-12-21'; // 20 days after 2026-12-01
    expect(paperLevel(emptyPaper('warn', '2026-12-01'), W)).toMatchObject({ level: 'amber', why: 'age', age: 20 });
    expect(paperLevel(emptyPaper('warn', '2026-12-01'), '2026-12-20').level).toBe('');
    expect(paperLevel(p({ session: '2027-02-01' }), W)).toMatchObject({ level: 'amber', why: 'age' });
    expect(paperLevel(p({ session: '' }), W)).toMatchObject({ level: 'amber', why: 'age' });
    // the session says more than the age when it is near or passed
    expect(paperLevel(p({ session: '2026-12-22' }), W)).toMatchObject({ level: 'red', why: 'session' });
    expect(paperLevel(p({ session: '2026-12-15' }), W)).toMatchObject({ level: 'late', why: 'session' });
    // back = calm; the number is the settings' (0 = off, 10 = earlier)
        expect(paperLevel({ ...emptyPaper('warn', '2026-12-01'), got: true }, W).level).toBe('');
    expect(paperLevel(emptyPaper('warn', '2026-12-01'), W, { late: 0 }).level).toBe('');
    expect(paperLevel(emptyPaper('warn', '2026-12-01'), '2026-12-11', { late: 10 }).level).toBe('amber');
    expect(paperLevel(emptyPaper('warn', ''), W).level).toBe('');
  });

  it('the two numbers come from the settings, with 3 and 20 when nothing is typed (0 turns the 20-day light off)', () => {
    expect(bailiffOpts(undefined)).toEqual({ lead: 3, late: 20 });
    expect(bailiffOpts({ alerts: { bailiffLead: '5', bailiffLate: '30' } })).toEqual({ lead: 5, late: 30 });
    expect(bailiffOpts({ alerts: { bailiffLead: 0, bailiffLate: 0 } })).toEqual({ lead: 3, late: 0 });
    expect(bailiffOpts({ alerts: { bailiffLate: '' } }).late).toBe(20);
    expect(bailiffOpts({ alerts: { bailiffLate: 'x' } }).late).toBe(20);
  });

  it('papers still out come first by the nearest session, warnings after them, then the ones back newest first', () => {
    const list = [
      { id: 'back-old', ...p({ got: true, gotAt: '2026-12-02' }) },
      { id: 'warn', ...emptyPaper('warn', '2026-12-03') },
      { id: 'far', ...p({ session: '2026-12-30' }) },
      { id: 'near', ...p({ session: '2026-12-12' }) },
      { id: 'back-new', ...p({ got: true, gotAt: '2026-12-08' }) },
    ];
    expect(sortPapers(list).map((x) => x.id)).toEqual(['near', 'far', 'warn', 'back-new', 'back-old']);
  });

  it('the watch counts only papers still out that are within the lead, nearest first', () => {
    const papers = { a: p({ session: '2026-12-12' }), b: p({ session: '2026-12-08' }), c: p({ session: '2026-12-30' }), d: p({ session: '2026-12-11', got: true }), e: emptyPaper('warn', '2026-12-01') };
    const w = paperWatch(papers, T);
    expect(w.count).toBe(2);
    expect(w.rows.map((r) => r.id)).toEqual(['b', 'a']);
  });

  it('the watch also holds the papers out for 20 days (after the ones with a near session), the oldest first', () => {
    const W = '2026-12-25';
    const papers = { old: emptyPaper('warn', '2026-12-01'), older: { ...emptyPaper('warn', '2026-11-20') }, near: p({ session: '2026-12-26' }), fresh: emptyPaper('warn', '2026-12-20') };
    const w = paperWatch(papers, W);
    expect(w.rows.map((r) => r.id)).toEqual(['near', 'older', 'old']);
    expect(w.rows.map((r) => r.why)).toEqual(['session', 'age', 'age']);
  });

  it('says it in words', () => {
    expect(levelText(-2)).toBe('الجلسة عدّت من 2 يوم');
    expect(levelText(0)).toBe('الجلسة النهارده');
    expect(levelText(1)).toBe('الجلسة بكرة');
    expect(levelText(3)).toBe('الجلسة بعد 3 يوم');
    expect(paperTag({ why: 'age', age: 24 })).toBe('بقاله 24 يوم عند المحضر');
    expect(paperTag({ why: 'session', days: 1 })).toBe('الجلسة بكرة');
  });
});
