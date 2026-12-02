import { h } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '../kit.jsx';
import { loose } from '../../core/lists.js';
import { caseTitle } from '../../core/cases.js';
import { inoLabel } from '../../core/works.js';
import { poaTitle, isCompany } from '../../core/archive.js';
import { toArDigits } from '../format.js';

/** Ctrl+K: one search for clients, cases, powers of attorney, archive files and pages. */
export function SearchPalette({ A, pages, go, onClose }) {
  const [q, setQ] = useState(''), [sel, setSel] = useState(0);
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); }, []);
  const { lists, cases = [], poas = [], archive = [] } = A;
  const results = useMemo(() => {
    const k = loose(q); if (!k) return pages.map(([key, label, icon]) => ({ g: 'اذهب إلى', icon, title: label, run: () => go(key) }));
    const out = [];
    for (const e of lists.entities) if (e.type !== 'office' && !e.off && loose(e.name).includes(k)) out.push({ g: 'الموكلين', icon: 'users', title: e.name, sub: e.review ? 'مستني مراجعة' : '', run: () => { try { sessionStorage.setItem('lf.openClient', e.id); } catch { /* ignore */ } go('clients'); } });
    for (const e of lists.entities) if (e.type !== 'office' && !e.off && isCompany(e) && loose(e.name).includes(k)) out.push({ g: 'الشركات', icon: 'building-2', title: e.name, sub: 'ملف الشركة والممثل القانوني', run: () => { try { sessionStorage.setItem('lf.openCompany', e.id); } catch { /* ignore */ } go('companies'); } });
    for (const c of cases) { const cl = lists.entities.find((e) => e.id === c.cc)?.name || ''; if (loose([caseTitle(c), cl, c.court, c.opponent, inoLabel(c)].join(' ')).includes(k)) out.push({ g: c.work ? 'الأعمال الإدارية' : 'القضايا', icon: 'scale', title: caseTitle(c), sub: [c.work && inoLabel(c) ? toArDigits(inoLabel(c)) : '', cl].filter(Boolean).join(' · '), run: () => A.openCase(c) }); }
    for (const p of poas) { const cl = (p.names || []).join(' '); if (loose([p.no, p.letter, p.year, cl, p.onBehalf].join(' ')).includes(k)) out.push({ g: 'التوكيلات', icon: 'stamp', title: 'توكيل ' + poaTitle(p), sub: cl, run: () => go('poas') }); }
    for (const f of archive) { const cl = lists.entities.find((e) => e.id === f.cc)?.name || f.client || ''; if (loose([cl, f.opponent, f.caseNo, f.year, f.subject, f.box].join(' ')).includes(k)) out.push({ g: 'ملفات الحفظ', icon: 'archive', title: cl + (f.caseNo ? ' — ' + f.caseNo + (f.year ? '/' + f.year : '') : ''), sub: [f.box, f.opponent].filter(Boolean).join(' · '), run: () => go('archive') }); }
    for (const [key, label, icon] of pages) if (loose(label).includes(k)) out.push({ g: 'اذهب إلى', icon, title: label, run: () => go(key) });
    return out.slice(0, 40);
  }, [q, lists, cases, poas, archive]);
  useEffect(() => setSel(0), [q]);
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === 'Enter' && results[sel]) { results[sel].run(); onClose(); }
  };
  let lastG = '';
  return (
    <div class="ov" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="md pal" onKeyDown={onKey}>
        <div class="pal-in"><Icon name="search" size={22} /><input ref={input} value={q} onInput={(e) => setQ(e.target.value)} placeholder="ابحث عن موكل أو قضية أو توكيل أو ملف حفظ…" /><kbd>Esc</kbd></div>
        <div class="pal-list">
          {results.length === 0 && <div class="empty">مفيش نتيجة لـ«{q}»</div>}
          {results.map((r, i) => { const head = r.g !== lastG; lastG = r.g; return <div key={i}>
            {head && <div class="pal-g">{r.g}</div>}
            <button class={'pal-r' + (i === sel ? ' on' : '')} onMouseEnter={() => setSel(i)} onClick={() => { r.run(); onClose(); }}><span class="pal-i"><Icon name={r.icon} size={18} /></span><span class="pal-t"><b>{r.title}</b>{r.sub ? <small>{r.sub}</small> : null}</span></button>
          </div>; })}
        </div>
        <div class="pal-f">↑↓ تنقّل · Enter فتح · Esc إغلاق{results.length ? ` · ${toArDigits(results.length)} نتيجة` : ''}</div>
      </div>
    </div>
  );
}
