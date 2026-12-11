// The notification center: every notification the program shows is also kept (per person, synced on all his devices),
// a bell with the unread count opens the list, and a tap on a notification — here or the system one — opens its place.
import { h } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from './kit.jsx';
import { useBack } from './back.js';
import { notify } from './platform.js';
import { inboxId, staleIds, ago } from '../core/inbox.js';

const S = { db: null, uid: '', mute: [] };
const AR = (v) => String(v).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

/**
 * Records notifications of one kind and shows the system notification (one for all of them).
 * items: [{id, t, b?, go?}] — id is the item's own key; go is where a tap leads (read by the app).
 * opts.title(n): the system title when there are several; opts.go: where that one leads; opts.silent: keep only, no popup.
 * Already read on another device → no popup again; except opts.renew (a daily reminder of something still late or near):
 * it comes back to the top as new.
 */
export async function push(kind, items, { title, go, silent, renew } = {}) {
  items = (items || []).filter(Boolean); if (!items.length) return;
  let show = items;
  if (S.db && S.uid) {
    const res = await Promise.all(items.map(async (it) => {
      try {
        const id = inboxId(kind, it.id), rec = { k: kind, t: it.t, b: it.b || '', go: it.go || go || null, at: Date.now() };
        const was = await S.db.inboxAdd(S.uid, id, rec);
        if (was && renew) { if (was.read || Date.now() - (+was.at || 0) > 12 * 36e5) await S.db.inboxRenew(S.uid, id, rec); return it; }
        return was?.read ? null : it;
      } catch { return it; }
    }));
    show = res.filter(Boolean);
  }
  if (silent || S.mute.includes(kind) || !show.length) return;
  if (show.length === 1) return notify(show[0].t, show[0].b || '', show[0].go || go);
  return notify(title ? title(show.length) : `${AR(show.length)} إشعارات جديدة`, show.slice(0, 6).map((x) => (x.b ? `${x.t}: ${x.b}` : x.t)).join('\n'), go || show[0].go);
}

/** The person's center: binds the recorder to him at once (before any screen notifies) and watches his list. */
export function useInbox(db, uid) {
  if (db && uid) { S.db = db; S.uid = uid; }
  const [items, setItems] = useState([]);
  const [prefs, setPrefs] = useState({});
  const cleaned = useRef(false);
  useEffect(() => {
    if (!db || !uid) return undefined;
    const a = db.watchInbox(uid, setItems, () => {});
    const b = db.watchInboxPrefs(uid, (p) => { setPrefs(p || {}); S.mute = (p && p.mute) || []; }, () => {});
    return () => { a && a(); b && b(); };
  }, [db, uid]);
  useEffect(() => {
    if (cleaned.current || !items.length) return;
    cleaned.current = true;
    const ids = staleIds(items); if (ids.length) db.inboxDel(uid, ids).catch(() => {});
  }, [items]);
  return useMemo(() => ({
    items, prefs, unread: items.filter((x) => !x.read).length,
    read: (ids) => (ids.length ? db.inboxRead(uid, ids).catch(() => {}) : null),
    del: (ids) => (ids.length ? db.inboxDel(uid, ids).catch(() => {}) : null),
    savePrefs: (v) => db.saveInboxPrefs(uid, v).catch(() => {}),
  }), [items, prefs, db, uid]);
}

/** The bell + its panel. kinds: [key, label, icon]; onGo(go) opens a notification's place. */
export function Bell({ inbox, kinds, onGo, cls = 'tn-ic', size = 19 }) {
  const [open, setOpen] = useState(false);
  css();
  if (!inbox) return null;
  return (
    <>
      <button class={cls + ' nc-bell'} onClick={() => setOpen(!open)} title="الإشعارات" aria-label="الإشعارات">
        <Icon name="bell" size={size} />{inbox.unread ? <span class="nc-n">{AR(inbox.unread > 99 ? '99+' : inbox.unread)}</span> : null}
      </button>
      {open && <Panel inbox={inbox} kinds={kinds} onClose={() => setOpen(false)} onGo={(g) => { setOpen(false); g && onGo?.(g); }} />}
    </>
  );
}

function Panel({ inbox, kinds, onClose, onGo }) {
  const [f, setF] = useState(''), [set, setSet] = useState(false), [onlyNew, setOnlyNew] = useState(false);
  useBack(true, onClose);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const K = Object.fromEntries(kinds.map((k) => [k[0], k]));
  const present = kinds.filter((k) => inbox.items.some((x) => x.k === k[0]));
  const list = inbox.items.filter((x) => (!f || x.k === f) && (!onlyNew || !x.read));
  const mute = inbox.prefs.mute || [];
  const tap = (x) => { if (!x.read) inbox.read([x.id]); onGo(x.go); };
  return (
    <div class="nc-wrap" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="nc-panel" role="dialog" aria-label="الإشعارات">
        <div class="nc-hd">
          <b>{set ? 'إعدادات الإشعارات' : 'الإشعارات'}</b>
          {!set && inbox.unread ? <span class="nc-pill">{AR(inbox.unread)} جديد</span> : null}
          <span style={{ flex: 1 }} />
          <button class="nc-ib" title={set ? 'رجوع' : 'الإعدادات'} aria-label={set ? 'رجوع' : 'الإعدادات'} onClick={() => setSet(!set)}><Icon name={set ? 'arrow-right' : 'settings'} size={17} /></button>
          <button class="nc-ib" title="قفل" aria-label="قفل" onClick={onClose}><Icon name="x" size={17} /></button>
        </div>
        {set ? <div class="nc-set">
          <p class="nc-mute">اختار الأنواع اللي يطلعلك عنها إشعار على الجهاز. الأنواع المقفولة بتفضل تتسجل هنا في المركز من غير ما تزعجك.</p>
          {kinds.map(([k, l, ic]) => <label key={k} class="nc-sw"><Icon name={ic} size={17} /><span>{l}</span>
            <input type="checkbox" checked={!mute.includes(k)} onChange={(e) => inbox.savePrefs({ mute: e.target.checked ? mute.filter((x) => x !== k) : [...mute, k] })} /></label>)}
        </div> : <>
          <div class="nc-chips">
            <button aria-pressed={!f && !onlyNew} onClick={() => { setF(''); setOnlyNew(false); }}>الكل</button>
            <button aria-pressed={onlyNew} onClick={() => setOnlyNew(!onlyNew)}>الجديد بس</button>
            {present.map(([k, l]) => <button key={k} aria-pressed={f === k} onClick={() => setF(f === k ? '' : k)}>{l}</button>)}
          </div>
          <div class="nc-list">
            {!list.length ? <div class="nc-empty"><Icon name="bell-off" size={28} /><div>{inbox.items.length ? 'مفيش إشعارات هنا' : 'مفيش إشعارات لسه'}</div></div>
              : list.map((x) => { const k = K[x.k] || [x.k, '', 'bell']; return (
                <button key={x.id} class={'nc-it' + (x.read ? '' : ' new')} onClick={() => tap(x)}>
                  <span class="nc-ic"><Icon name={k[2]} size={17} /></span>
                  <span class="nc-tx"><b>{AR(x.t)}</b>{x.b ? <span class="nc-b">{AR(x.b)}</span> : null}<small>{k[1] ? `${k[1]} · ` : ''}{ago(+x.at || 0)}</small></span>
                  {!x.read && <i class="nc-dot" />}
                </button>); })}
          </div>
          <div class="nc-ft">
            <button disabled={!inbox.unread} onClick={() => inbox.read(inbox.items.filter((x) => !x.read).map((x) => x.id))}><Icon name="check-check" size={16} />علّم الكل مقروء</button>
            <button disabled={!inbox.items.some((x) => x.read)} onClick={() => inbox.del(inbox.items.filter((x) => x.read).map((x) => x.id))}><Icon name="trash" size={16} />امسح المقروء</button>
          </div>
        </>}
      </div>
    </div>
  );
}

let styled = false;
function css() {
  if (styled || typeof document === 'undefined') return; styled = true;
  const st = document.createElement('style');
  st.textContent = `
.nc-bell{position:relative}
.nc-n{position:absolute;top:-4px;inset-inline-end:-4px;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#d64545;color:#fff;font-size:11px;font-weight:700;line-height:18px;text-align:center;box-shadow:0 0 0 2px rgba(0,0,0,.08)}
.nc-wrap{position:fixed;inset:0;z-index:300;background:rgba(10,20,35,.18)}
.nc-panel{position:absolute;top:calc(64px + env(safe-area-inset-top));inset-inline-end:16px;width:420px;max-width:calc(100vw - 16px);max-height:min(78vh,720px);display:flex;flex-direction:column;background:var(--card,#fff);color:var(--ink,#14283f);border:1px solid var(--line,#e1e8e5);border-radius:18px;box-shadow:0 18px 50px rgba(10,20,35,.25);overflow:hidden;direction:rtl;text-align:right}
@media (max-width:700px){.nc-panel{inset-inline:8px;width:auto;top:calc(10px + env(safe-area-inset-top));max-height:calc(100vh - 20px - env(safe-area-inset-top))}}
.nc-hd{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--line,#e1e8e5)}
.nc-hd b{font-size:16px}
.nc-pill{background:#fde8e8;color:#b83232;border-radius:20px;padding:1px 9px;font-size:12px;font-weight:700}
.nc-ib{border:0;background:var(--soft,#eef3f1);color:inherit;width:32px;height:32px;border-radius:10px;display:inline-grid;place-items:center;cursor:pointer}
.nc-chips{display:flex;gap:6px;padding:10px 12px;overflow-x:auto;border-bottom:1px solid var(--line,#e1e8e5);flex:none}
.nc-chips button{flex:none;border:1px solid var(--line,#e1e8e5);background:var(--card,#fff);color:inherit;border-radius:20px;padding:4px 11px;font:inherit;font-size:13px;cursor:pointer;white-space:nowrap}
.nc-chips button[aria-pressed=true]{background:var(--ink,#14283f);color:var(--card,#fff);border-color:transparent}
.nc-list{overflow-y:auto;flex:1}
.nc-it{display:flex;align-items:flex-start;gap:10px;width:100%;border:0;border-bottom:1px solid var(--line,#e1e8e5);background:transparent;color:inherit;padding:11px 14px;text-align:right;font:inherit;cursor:pointer}
.nc-it:hover{background:var(--soft,#eef3f1)}
.nc-it.new{background:rgba(47,109,176,.06)}
.nc-ic{flex:none;width:34px;height:34px;border-radius:10px;background:var(--soft,#eef3f1);display:grid;place-items:center;color:var(--ink,#14283f)}
.nc-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.nc-tx b{font-weight:500;font-size:14px}
.nc-it.new .nc-tx b{font-weight:700}
.nc-b{font-size:13px;color:var(--mute,#5d6d68);white-space:pre-line;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.nc-tx small{font-size:11.5px;color:var(--mute,#5d6d68)}
.nc-dot{flex:none;width:9px;height:9px;border-radius:50%;background:#2f6db0;margin-top:6px}
.nc-empty{padding:40px 10px;text-align:center;color:var(--mute,#5d6d68);display:grid;gap:8px;justify-items:center}
.nc-ft{display:flex;gap:8px;padding:10px 12px;border-top:1px solid var(--line,#e1e8e5);flex:none}
.nc-ft button{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--line,#e1e8e5);background:var(--card,#fff);color:inherit;border-radius:10px;padding:7px;font:inherit;font-size:13px;cursor:pointer}
.nc-ft button:disabled{opacity:.45;cursor:default}
.nc-set{padding:12px 14px;overflow-y:auto}
.nc-mute{color:var(--mute,#5d6d68);font-size:13px;margin:0 0 10px}
.nc-sw{display:flex;align-items:center;gap:10px;padding:10px 4px;border-bottom:1px solid var(--line,#e1e8e5);cursor:pointer}
.nc-sw span{flex:1}
.nc-sw input{width:20px;height:20px;flex:none}
`;
  document.head.appendChild(st);
}
