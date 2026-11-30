const nf = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const sg = (v) => (Math.round((+v || 0) * 100) / 100 < 0 ? '-' : '');
export const money = (v) => sg(v) + nf.format(Math.abs(Math.round((+v || 0) * 100) / 100));
export const money2 = (v) => sg(v) + nf2.format(Math.abs(Math.round((+v || 0) * 100) / 100));
export const num = (v) => nf.format(+v || 0);
const ad = '٠١٢٣٤٥٦٧٨٩';
export const toArDigits = (s) => String(s).replace(/\d/g, (d) => ad[d]);
/** parse user input that may contain Arabic digits / separators */
export const toEnDigits = (s) => String(s ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
export const parseAmount = (s) => {
  const t = String(s ?? '').replace(/[٠-٩]/g, (d) => ad.indexOf(d)).replace(/[٬,\s]/g, '').replace('٫', '.');
  const v = parseFloat(t);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN;
};
export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
// One date format everywhere: day/month/year
export const fmtDate = (d) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? toArDigits(`${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`) : d || '');
export const fmtDateLong = (d) => (d ? toArDigits(`${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`) : '');
export const ymLabel = (ym) => toArDigits(`${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`);
const p2 = (n) => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const thisMonth = () => today().slice(0, 7);
export const monthStart = (ym) => `${ym}-01`;
export const monthEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return `${ym}-${p2(new Date(y, m, 0).getDate())}`; };
export const daysAgo = (n) => { const d = new Date(Date.now() - n * 864e5); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export const timeAgo = (ts) => {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'دلوقتي'; if (s < 3600) return `من ${toArDigits(Math.round(s / 60))} دقيقة`;
  if (s < 86400) return `من ${toArDigits(Math.round(s / 3600))} ساعة`; return `من ${toArDigits(Math.round(s / 86400))} يوم`;
};
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
