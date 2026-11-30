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
});
