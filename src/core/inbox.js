// The notification center (pure parts): what kinds each app has, ids, which old ones to clear, and «من قد إيه».

/** [key, label, icon, color] — the kinds of each app; the center filters by them and each can be muted on the device. */
export const KINDS = {
  admin: [
    ['dec', 'قرارات الجلسات', 'gavel', '#1B3E63'],
    ['sess', 'جلسات بكرة', 'calendar-days', '#2f6db0'],
    ['case', 'القضايا والمطلوب مني', 'scale', '#c0392b'],
    ['work', 'الأعمال الإدارية', 'folder-open', '#0e7c86'],
    ['task', 'المهام', 'list-checks', '#1f8a70'],
    ['client', 'الموكلين', 'briefcase', '#6d5bd0'],
    ['files', 'التوكيلات والأرشيف', 'stamp', '#8d6e63'],
    ['req', 'طلبات المحامين', 'inbox', '#3d8bd6'],
    ['leave', 'الإجازات', 'calendar-days', '#a05cb8'],
    ['due', 'المستحقات والمواعيد', 'alarm-clock', '#d9822b'],
    ['over', 'مصاريف عدّت الحد', 'trending-up', '#c0392b'],
    ['tax', 'الضرائب والشغل الشهري', 'receipt', '#1f8a70'],
    ['co', 'مواعيد الشركات', 'building-2', '#b8892b'],
    ['bf', 'المحضرين', 'mailbox', '#5a6b7d'],
  ],
  lawyer: [
    ['req', 'طلباتي والعهدة', 'wallet', '#2f6db0'],
    ['tom', 'جلسات بكرة', 'scale', '#1B3E63'],
    ['miss', 'قرارات الجلسات', 'gavel', '#c0392b'],
    ['case', 'قضاياي الجديدة', 'briefcase', '#6d5bd0'],
    ['edit', 'اقتراحاتي', 'circle-check', '#3d8bd6'],
    ['work', 'الأعمال الإدارية', 'folder-open', '#0e7c86'],
    ['bf', 'المحضرين', 'mailbox', '#5a6b7d'],
    ['task', 'المهام', 'list-checks', '#1f8a70'],
    ['arch', 'ملفات الحفظ', 'archive', '#8d6e63'],
    ['leave', 'الإجازات', 'calendar-days', '#8a5cc2'],
    ['att', 'الحضور', 'sun', '#d9822b'],
  ],
  partner: [
    ['dec', 'قرارات الجلسات', 'gavel', '#1B3E63'],
    ['tom', 'جلسات بكرة', 'scale', '#2f6db0'],
  ],
  client: [
    ['case', 'تحديثات القضايا', 'scale', '#1B3E63'],
    ['sess', 'الجلسات', 'calendar-days', '#2f6db0'],
    ['pay', 'الأقساط', 'wallet', '#1f8a70'],
    ['due', 'مواعيد الشركة', 'building-2', '#b8892b'],
  ],
};

/** A document id from a kind and the item's own key (the same thing on two devices gets the same id). */
export const inboxId = (kind, key) => `${kind}_${String(key)}`.replace(/[/\s.#$[\]]+/g, '_').slice(0, 300);

const DAY = 864e5;
/** Ids to clear on their own: read ones after 60 days, any after 120 days. */
export const staleIds = (items, now = Date.now()) => items.filter((x) => now - (+x.at || 0) > (x.read ? 60 : 120) * DAY).map((x) => x.id);

const AR = (v) => String(v).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
/** «دلوقتي» / «من ٥ دقايق» / «من ٣ ساعات» / «امبارح» / the date. */
export function ago(at, now = Date.now()) {
  const m = Math.floor((now - at) / 60000);
  if (m < 1) return 'دلوقتي';
  if (m < 60) return `من ${AR(m)} ${m <= 10 ? 'دقايق' : 'دقيقة'}`;
  const h = Math.floor(m / 60);
  if (h < 24) return h === 1 ? 'من ساعة' : h === 2 ? 'من ساعتين' : `من ${AR(h)} ${h <= 10 ? 'ساعات' : 'ساعة'}`;
  const a = new Date(at), n = new Date(now);
  const days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / DAY);
  if (days === 1) return 'امبارح';
  if (days < 7) return `من ${AR(days)} أيام`;
  return AR(`${String(a.getDate()).padStart(2, '0')}/${String(a.getMonth() + 1).padStart(2, '0')}/${a.getFullYear()}`);
}

const hash = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
/** What decision each session has now ({id: text}). */
export const decisionMarks = (sessions) => Object.fromEntries(sessions.filter((s) => s.decision).map((s) => [s.id, String(s.decision)]));
/** Sessions whose decision is new or changed since `seen` (null = first time on this device: nothing). Each with a key for its id. */
export function newDecisions(seen, sessions) {
  if (!seen) return [];
  return sessions.filter((s) => s.decision && seen[s.id] !== String(s.decision)).map((s) => ({ s, key: s.id + '_' + hash(String(s.decision)) }));
}

/** The list grouped by kind: [{k, items, unread, at}] — groups with something new first, then the latest. */
export function groupByKind(items) {
  const m = new Map();
  for (const x of items) { let g = m.get(x.k); if (!g) m.set(x.k, (g = { k: x.k, items: [], unread: 0, at: 0 })); g.items.push(x); if (!x.read) g.unread++; g.at = Math.max(g.at, +x.at || 0); }
  return [...m.values()].sort((a, b) => (!!b.unread - !!a.unread) || b.at - a.at);
}
