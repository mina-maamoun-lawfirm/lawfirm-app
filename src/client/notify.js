// Local notifications on the client's phone (no server push): reminders are scheduled from the last copy the phone has,
// and a notice shows when the office's copy changed since the app was last opened.
import { isAndroid } from '../ui/platform.js';
import { buildReminders, signatures, changedCases, centerItems } from './reminders.js';
import { push } from '../ui/Inbox.jsx';

const SEEN = 'cl.seen';
async function ln() { try { return (await import('@capacitor/local-notifications')).LocalNotifications; } catch { return null; } }
async function allowed(LN) {
  try { let p = await LN.checkPermissions(); if (p.display !== 'granted') p = await LN.requestPermissions(); return p.display === 'granted'; } catch { return false; }
}

/** Re-schedules every reminder from the copy; safe to call on each new copy. */
export async function scheduleReminders(data) {
  if (!isAndroid || !data) return;
  const LN = await ln(); if (!LN || !(await allowed(LN))) return;
  try {
    const p = await LN.getPending();
    if (p.notifications?.length) await LN.cancel({ notifications: p.notifications.map((n) => ({ id: n.id })) });
    const list = buildReminders(data);
    if (list.length) await LN.schedule({ notifications: list });
  } catch (e) { console.warn('reminders', e); }
}

/** Announces what is new since the last time the client opened the app (kept in the center too). */
export async function announceChanges(data) {
  if (!data) return;
  let seen = null; try { seen = JSON.parse(localStorage.getItem(SEEN) || 'null'); } catch { /* ignore */ }
  const list = changedCases(seen, data);
  const now = signatures(data);
  try { localStorage.setItem(SEEN, JSON.stringify(now)); } catch { /* ignore */ }
  if (list.length) await push('case', list.map(({ c, what }) => ({ id: `${c.id}|${now[c.id].join('|')}`.slice(0, 200), t: `جديد في قضيتك ${c.title}`, b: what, go: { case: c.id } })), { title: (n) => `${n} تحديثات في قضاياك`, go: { tab: 'cases' }, silent: !isAndroid });
  // the phone's own reminders show these at their time; the center keeps them
  const groups = {}; for (const x of centerItems(data)) (groups[x.kind] ||= []).push(x);
  for (const k in groups) push(k, groups[k], { silent: true });
}
