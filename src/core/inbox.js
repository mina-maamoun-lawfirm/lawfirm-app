// The notification center (pure parts): what kinds each app has, ids, which old ones to clear, and «من قد إيه».

/** [key, label, icon] — the kinds of each app; the center filters by them and each can be muted on the device. */
export const KINDS = {
  admin: [
    ['req', 'طلبات المحامين', 'inbox'],
    ['leave', 'الإجازات', 'calendar-days'],
    ['due', 'المستحقات والمواعيد', 'alarm-clock'],
    ['over', 'مصاريف عدّت الحد', 'trending-up'],
    ['tax', 'الضرائب والشغل الشهري', 'receipt'],
    ['co', 'مواعيد الشركات', 'building-2'],
    ['bf', 'المحضرين', 'mailbox'],
  ],
  lawyer: [
    ['req', 'طلباتي والعهدة', 'wallet'],
    ['tom', 'جلسات بكرة', 'scale'],
    ['miss', 'قرارات الجلسات', 'gavel'],
    ['task', 'المهام', 'list-checks'],
    ['arch', 'ملفات الحفظ', 'archive'],
    ['leave', 'الإجازات', 'calendar-days'],
    ['att', 'الحضور', 'sun'],
  ],
  partner: [
    ['dec', 'قرارات الجلسات', 'gavel'],
    ['tom', 'جلسات بكرة', 'scale'],
  ],
  client: [
    ['case', 'تحديثات القضايا', 'scale'],
    ['sess', 'الجلسات', 'calendar-days'],
    ['pay', 'الأقساط', 'wallet'],
    ['due', 'مواعيد الشركة', 'building-2'],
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
