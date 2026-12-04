// The sessions an app works with. Once the office's cases carry their summaries (settings.sessWindow), only recent sessions,
// upcoming ones and those still waiting for a decision are read, plus every session of the cases that need their whole
// history (an open case file, the cases clients follow in their app). Before that, all sessions are read as always.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { sessionsSince } from '../core/cases.js';
import { today as todayStr } from './format.js';

export function useSessionsFeed(db, { on = true, windowed, full = [], h } = {}) {
  const [live, setLive] = useState(null), [extra, setExtra] = useState([]);
  const t = todayStr();
  useEffect(() => {
    if (!on) return undefined;
    setLive(null);
    return windowed ? db.watchLiveSessions(setLive, () => {}, sessionsSince(t)) : db.watchSessions(setLive, () => {}, h ? { h } : {});
  }, [db, on, windowed, t, h]);
  const key = windowed ? [...new Set(full.filter(Boolean))].sort().join(',') : '';
  useEffect(() => {
    if (!on || !key) { setExtra([]); return undefined; }
    return db.watchCaseSessions(key.split(','), setExtra, () => {});
  }, [db, on, key]);
  return useMemo(() => {
    if (!live) return null;
    if (!extra.length) return live;
    const m = new Map(live.map((s) => [s.id, s])); for (const s of extra) m.set(s.id, s);
    return [...m.values()];
  }, [live, extra]);
}
