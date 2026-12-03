import { describe, it, expect } from 'vitest';
import { applyEdit } from '../src/core/applyEdit.js';
import { TRANSFER } from '../src/core/legal.js';

const base = { id: 'c1', no: '100', year: '2024', court: 'محكمة شبرا الخيمة', circuit: '3', kind: 'مدني', degree: 'أول درجة', cc: 'e1', clientRole: 'مدعي', opponent: 'خصم', lawyers: ['h1', 'h2'], subject: 'موضوع' };
const upcoming = { id: 's1', caseId: 'c1', d: '2027-01-10', h: 'h2', court: base.court, circuit: '3', cc: 'e1', title: 'x', status: 'upcoming' };
const done = { id: 's0', caseId: 'c1', d: '2024-05-01', h: 'h1', court: base.court, circuit: '3', cc: 'e1', title: 'x', status: 'done', decision: 'تأجيل' };

const stub = () => {
  const calls = [];
  const db = {
    saveCase: async (v) => calls.push(['saveCase', v]),
    saveSession: async (v) => calls.push(['saveSession', v]),
    recordDecision: async (s, d, by) => calls.push(['recordDecision', s, d, by]),
    saveSettings: async (v) => calls.push(['saveSettings', v]),
    decideEdit: async (id, ok, by) => calls.push(['decideEdit', id, ok, by]),
  };
  return { db, calls, of: (k) => calls.filter((x) => x[0] === k) };
};
const env = (db, over = {}) => ({ db, cases: [base], sessions: [done, upcoming], settings: {}, can: () => false, user: { uid: 'owner1' }, ...over });

describe('applyEdit', () => {
  it('a case edit changes the case and marks the proposal approved', async () => {
    const { db, calls, of } = stub();
    await applyEdit({ id: 'e1', kind: 'case', caseId: 'c1', h: 'h2', by: 'u2', changes: { subject: 'موضوع جديد' } }, env(db));
    expect(of('saveCase')[0][1]).toMatchObject({ id: 'c1', subject: 'موضوع جديد', court: base.court });
    expect(calls[calls.length - 1]).toEqual(['decideEdit', 'e1', true, 'owner1']);
  });

  it('a new court / circuit reaches the upcoming sessions but never the finished ones', async () => {
    const { db, of } = stub();
    await applyEdit({ id: 'e1', kind: 'case', caseId: 'c1', h: 'h2', by: 'u2', changes: { court: 'محكمة الجيزة', circuit: '9' } }, env(db));
    const saved = of('saveSession').map((x) => x[1]);
    expect(saved.map((s) => s.id)).toEqual(['s1']);
    expect(saved[0]).toMatchObject({ court: 'محكمة الجيزة', circuit: '9' });
  });

  it('a lawyer who left the case no longer holds its upcoming session', async () => {
    const { db, of } = stub();
    await applyEdit({ id: 'e1', kind: 'case', caseId: 'c1', h: 'h2', by: 'u2', changes: { lawyers: ['h1'] } }, env(db));
    expect(of('saveSession')[0][1].h).toBe('h1');
  });

  it('adds a typed court to the saved legal lists only when the owner may edit settings', async () => {
    const settings = { legal: { courts: [{ id: 'k1', name: 'محكمة شبرا الخيمة', circuits: [] }] } };
    const ch = { court: 'محكمة المنصورة', circuit: '2' };
    const a = stub();
    await applyEdit({ id: 'e1', kind: 'case', caseId: 'c1', h: 'h2', by: 'u2', changes: ch }, env(a.db, { settings, can: (k) => k === 'settings' }));
    expect(a.of('saveSettings')).toHaveLength(1);
    expect(JSON.stringify(a.of('saveSettings')[0][1].legal.courts)).toContain('محكمة المنصورة');
    const b = stub();
    await applyEdit({ id: 'e2', kind: 'case', caseId: 'c1', h: 'h2', by: 'u2', changes: ch }, env(b.db, { settings, can: () => false }));
    expect(b.of('saveSettings')).toHaveLength(0);
  });

  it('a session proposal creates one upcoming session under a stable id (a retry cannot add it twice)', async () => {
    const { db, of } = stub();
    const e = { id: 'e9', kind: 'session', caseId: 'c1', h: 'h2', by: 'u2', session: { d: '2027-03-01', note: 'ملاحظة' } };
    await applyEdit(e, env(db)); await applyEdit(e, env(db));
    const s = of('saveSession').map((x) => x[1]);
    expect(s).toHaveLength(2);
    expect(s[0].id).toBe('pe9'); expect(s[1].id).toBe('pe9');
    expect(s[0]).toMatchObject({ caseId: 'c1', d: '2027-03-01', h: 'h2', status: 'upcoming', court: base.court, cc: 'e1', by: 'u2', note: 'ملاحظة' });
  });

  it('a decision proposal records the decision for the lawyer who sent it', async () => {
    const { db, of } = stub();
    const decision = { decision: 'تأجيل للمذكرات', note: '', next: '2027-02-01', deadline: null, judgment: null, circuit: '' };
    await applyEdit({ id: 'e3', kind: 'decision', caseId: 'c1', h: 'h2', by: 'u2', sessionId: 's1', decision }, env(db));
    expect(of('recordDecision')[0].slice(1)).toEqual([upcoming, decision, 'u2']);
    expect(of('saveCase')).toHaveLength(0);
  });

  it('a transfer decision moves the case to the new circuit', async () => {
    const { db, of } = stub();
    const decision = { decision: TRANSFER, next: '2027-02-01', circuit: '12' };
    await applyEdit({ id: 'e4', kind: 'decision', caseId: 'c1', h: 'h2', by: 'u2', sessionId: 's1', decision }, env(db));
    expect(of('saveCase')[0][1]).toMatchObject({ id: 'c1', circuit: '12' });
  });

  it('refuses (and leaves the proposal pending) when the case or the session is gone', async () => {
    const a = stub();
    await expect(applyEdit({ id: 'e5', kind: 'case', caseId: 'gone', changes: { subject: 'x' } }, env(a.db))).rejects.toThrow('القضية دي اتمسحت');
    const b = stub();
    await expect(applyEdit({ id: 'e6', kind: 'decision', caseId: 'c1', sessionId: 'nope', decision: { decision: 'تأجيل' } }, env(b.db))).rejects.toThrow('الجلسة دي اتمسحت');
    expect(a.calls).toHaveLength(0); expect(b.calls).toHaveLength(0);
  });

  it('a note lands on the file log once, with the day and the lawyer', async () => {
    const { db, of } = stub();
    const e = { id: 'n1', kind: 'note', caseId: 'c1', h: 'h2', by: 'u2', ts: new Date(2026, 11, 3, 10).getTime(), text: 'كلّمت الموكل' };
    await applyEdit(e, env(db));
    const saved = of('saveCase')[0][1];
    expect(saved.log).toEqual([{ d: '2026-12-03', h: 'h2', t: 'كلّمت الموكل', eid: 'n1' }]);
    // a retry after a half-finished approval must not write it twice
    await applyEdit(e, env(db, { cases: [saved] }));
    expect(of('saveCase')).toHaveLength(1);
    expect(of('decideEdit')).toHaveLength(2); // still marked approved
  });

  it('a ticked step records the day and who; a paper is ticked on its own', async () => {
    const { db, of } = stub();
    await applyEdit({ id: 's1', kind: 'step', caseId: 'c1', h: 'h2', by: 'u2', ts: 1, step: 'العقد', on: true, d: '2026-12-02' }, env(db));
    expect(of('saveCase')[0][1]).toMatchObject({ stepsDone: ['العقد'], stepLog: { العقد: { d: '2026-12-02', h: 'h2' } } });
    await applyEdit({ id: 's2', kind: 'step', caseId: 'c1', h: 'h2', by: 'u2', ts: 1, step: 'العقد', doc: 'صورة البطاقة', on: true }, env(db));
    expect(of('saveCase')[1][1].docsDone).toEqual({ العقد: ['صورة البطاقة'] });
  });

  it('ticking a step that is already ticked changes nothing (an approval retried)', async () => {
    const { db, of } = stub();
    const c = { ...base, stepsDone: ['العقد'], stepLog: { العقد: { d: '2026-12-01', h: 'h1' } } };
    await applyEdit({ id: 's3', kind: 'step', caseId: 'c1', h: 'h2', by: 'u2', ts: 1, step: 'العقد', on: true, d: '2026-12-09' }, env(db, { cases: [c] }));
    expect(of('saveCase')[0][1].stepLog).toEqual({ العقد: { d: '2026-12-01', h: 'h1' } });
  });

  it('a new follow-up date moves the session and remembers the old one', async () => {
    const { db, of } = stub();
    await applyEdit({ id: 'r1', kind: 'resched', caseId: 'c1', h: 'h2', by: 'u2', sessionId: 's1', to: '2027-01-25', note: 'الجهة مغلقة' }, env(db));
    expect(of('saveSession')[0][1]).toMatchObject({ id: 's1', d: '2027-01-25', moved: { from: '2027-01-10', why: 'الجهة مغلقة' } });
  });

  it('refuses to move a follow-up that already has a result', async () => {
    const { db, calls } = stub();
    await expect(applyEdit({ id: 'r2', kind: 'resched', caseId: 'c1', h: 'h2', by: 'u2', sessionId: 's0', to: '2027-01-25' }, env(db))).rejects.toThrow('اتسجل له قرار');
    expect(calls).toHaveLength(0);
  });

  it('approving several proposals in a row builds on the case each one just wrote (none overwrites the last)', async () => {
    const { db, of } = stub();
    const step = { id: 'a1', kind: 'step', caseId: 'c1', h: 'h2', by: 'u2', ts: 1, step: 'العقد', on: true, d: '2026-12-02' };
    const doc = { id: 'a2', kind: 'step', caseId: 'c1', h: 'h2', by: 'u2', ts: 2, step: 'العقد', doc: 'صورة البطاقة', on: true };
    const note = { id: 'a3', kind: 'note', caseId: 'c1', h: 'h2', by: 'u2', ts: new Date(2026, 11, 3, 10).getTime(), text: 'ملاحظة' };
    let cur = [base];
    for (const e of [step, doc, note]) { const r = await applyEdit(e, env(db, { cases: cur })); cur = cur.map((x) => (x.id === r.c.id ? r.c : x)); }
    const last = of('saveCase').at(-1)[1];
    expect(last.stepsDone).toEqual(['العقد']);
    expect(last.docsDone).toEqual({ العقد: ['صورة البطاقة'] });
    expect(last.log).toHaveLength(1);
  });

  it('returns no case when the proposal did not touch it', async () => {
    const { db } = stub();
    const r = await applyEdit({ id: 'r9', kind: 'resched', caseId: 'c1', h: 'h2', by: 'u2', sessionId: 's1', to: '2027-01-25' }, env(db));
    expect(r.c).toBeNull();
  });
});
