// The notification center: every notification the program shows is also kept (per person, synced on all his devices),
// a bell with the unread count opens the list, and a tap on a notification — here or the system one — opens its place.
import { h } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from './kit.jsx';
import { useBack } from './back.js';
import { notify } from './platform.js';
import { inboxId, staleIds, ago, groupByKind } from '../core/inbox.js';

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
  const [set, setSet] = useState(false), [onlyNew, setOnlyNew] = useState(false), [open, setOpen] = useState({});
  useBack(true, onClose);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  const K = Object.fromEntries(kinds.map((k) => [k[0], k]));
  const groups = groupByKind(inbox.items.filter((x) => !onlyNew || !x.read));
  const single = groups.length === 1;
  const mute = inbox.prefs.mute || [];
  const tap = (x) => { if (!x.read) inbox.read([x.id]); onGo(x.go); };
  const kindOf = (k) => K[k] || [k, 'إشعارات', 'bell', '#5a6b7d'];
  const chip = (c, ic, sz = 18) => <span class="nc-ic" style={{ background: c + '1f', color: c }}><Icon name={ic} size={sz} /></span>;
  return (
    <div class="nc-wrap" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="nc-panel" role="dialog" aria-label="الإشعارات">
        <div class="nc-hd">
          <span class="nc-hic"><Icon name={set ? 'settings' : 'bell'} size={19} /></span>
          <span class="nc-ht"><b>{set ? 'إعدادات الإشعارات' : 'الإشعارات'}</b>{!set && <small>{inbox.unread ? `${AR(inbox.unread)} جديد من ${AR(inbox.items.length)}` : inbox.items.length ? 'كله مقروء' : ''}</small>}</span>
          <button class="nc-ib" title={set ? 'رجوع' : 'الإعدادات'} aria-label={set ? 'رجوع' : 'الإعدادات'} onClick={() => setSet(!set)}><Icon name={set ? 'arrow-right' : 'settings'} size={17} /></button>
          <button class="nc-ib" title="قفل" aria-label="قفل" onClick={onClose}><Icon name="x" size={17} /></button>
        </div>
        {set ? <div class="nc-set">
          <p class="nc-mute">اختار الأنواع اللي يطلعلك عنها إشعار على الجهاز. الأنواع المقفولة بتفضل تتسجل هنا في المركز من غير ما تزعجك.</p>
          {kinds.map(([k, l, ic, c]) => <label key={k} class="nc-sw">{chip(c, ic, 16)}<span>{l}</span>
            <input type="checkbox" checked={!mute.includes(k)} onChange={(e) => inbox.savePrefs({ mute: e.target.checked ? mute.filter((x) => x !== k) : [...mute, k] })} /></label>)}
        </div> : <>
          <div class="nc-seg"><button aria-pressed={!onlyNew} onClick={() => setOnlyNew(false)}>الكل</button><button aria-pressed={onlyNew} onClick={() => setOnlyNew(true)}>الجديد بس{inbox.unread ? ` (${AR(inbox.unread)})` : ''}</button></div>
          <div class="nc-list">
            {!groups.length ? <div class="nc-empty"><Icon name="bell-off" size={30} /><div>{inbox.items.length ? 'مفيش إشعارات جديدة' : 'مفيش إشعارات لسه'}</div></div>
              : groups.map((g) => {
                const [, l, ic, c] = kindOf(g.k); const isOpen = single || open[g.k];
                const names = g.items.slice(0, 2).map((x) => AR(x.t)).join(' · ') + (g.items.length > 2 ? ` · +${AR(g.items.length - 2)}` : '');
                return (
                  <section key={g.k} class={'nc-g' + (g.unread ? ' new' : '')} style={{ '--kc': c }}>
                    <button class="nc-gh" onClick={() => setOpen({ ...open, [g.k]: !isOpen })} aria-expanded={isOpen}>
                      {chip(c, ic)}
                      <span class="nc-gt"><b>{l}</b>{!isOpen && <span class="nc-gp">{names}</span>}<small>{ago(g.at)}</small></span>
                      <span class={'nc-cnt' + (g.unread ? ' on' : '')}>{AR(g.unread || g.items.length)}</span>
                      {!single && <Icon name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} />}
                    </button>
                    {isOpen && <div class="nc-gi">
                      {g.items.map((x) => <button key={x.id} class={'nc-it' + (x.read ? '' : ' new')} onClick={() => tap(x)}>
                        <i class="nc-dot" />
                        <span class="nc-tx"><b>{AR(x.t)}</b>{x.b ? <span class="nc-b">{AR(x.b)}</span> : null}<small>{ago(+x.at || 0)}</small></span>
                        {x.go ? <Icon name="chevron-left" size={16} /> : null}
                      </button>)}
                      {g.unread > 0 && <button class="nc-gr" onClick={() => inbox.read(g.items.filter((x) => !x.read).map((x) => x.id))}><Icon name="check" size={15} />علّم «{l}» مقروء</button>}
                    </div>}
                  </section>);
              })}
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
.nc-wrap{position:fixed;inset:0;z-index:300;background:rgba(10,20,35,.22)}
.nc-panel{position:absolute;top:calc(64px + env(safe-area-inset-top));inset-inline-end:16px;width:560px;max-width:calc(100vw - 16px);height:min(84vh,820px);display:flex;flex-direction:column;background:var(--bg,#f6f8f7);color:var(--ink,#14283f);border:1px solid var(--line,#e1e8e5);border-radius:20px;box-shadow:0 22px 60px rgba(10,20,35,.28);overflow:hidden;direction:rtl;text-align:right}
@media (max-width:700px){.nc-panel{inset-inline:6px;width:auto;top:calc(8px + env(safe-area-inset-top));height:calc(100vh - 16px - env(safe-area-inset-top))}}
.nc-hd{display:flex;align-items:center;gap:10px;padding:14px 16px;background:#1B3E63;color:#fff}
.nc-hic{width:38px;height:38px;border-radius:12px;background:rgba(255,255,255,.14);display:grid;place-items:center;flex:none}
.nc-ht{flex:1;display:flex;flex-direction:column;min-width:0}.nc-ht b{font-size:17px}.nc-ht small{opacity:.8;font-size:12.5px}
.nc-ib{border:0;background:rgba(255,255,255,.14);color:#fff;width:34px;height:34px;border-radius:10px;display:inline-grid;place-items:center;cursor:pointer;flex:none}
.nc-seg{display:flex;gap:4px;margin:12px 14px 4px;padding:4px;background:var(--soft,#eef3f1);border-radius:12px;flex:none}
.nc-seg button{flex:1;border:0;background:transparent;color:inherit;border-radius:9px;padding:7px;font:inherit;font-size:13.5px;cursor:pointer}
.nc-seg button[aria-pressed=true]{background:var(--card,#fff);font-weight:700;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.nc-list{overflow-y:auto;flex:1;padding:8px 14px 14px;display:flex;flex-direction:column;gap:10px}
.nc-g{flex-shrink:0;background:var(--card,#fff);border:1px solid var(--line,#e1e8e5);border-radius:16px;overflow:hidden;border-inline-start:4px solid var(--kc)}
.nc-g:not(.new){opacity:.86}
.nc-gh{display:flex;align-items:center;gap:12px;width:100%;border:0;background:transparent;color:inherit;padding:13px 14px;text-align:right;font:inherit;cursor:pointer}
.nc-ic{flex:none;width:42px;height:42px;border-radius:13px;display:grid;place-items:center}
.nc-gt{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.nc-gt b{font-size:15px}
.nc-gp{font-size:13px;color:var(--mute,#5d6d68);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nc-gt small,.nc-tx small{font-size:11.5px;color:var(--mute,#5d6d68)}
.nc-cnt{flex:none;min-width:26px;height:26px;padding:0 8px;border-radius:13px;background:var(--soft,#eef3f1);color:var(--mute,#5d6d68);font-weight:700;font-size:13px;display:grid;place-items:center}
.nc-cnt.on{background:var(--kc);color:#fff}
.nc-gi{border-top:1px solid var(--line,#e1e8e5)}
.nc-it{display:flex;align-items:flex-start;gap:10px;width:100%;border:0;border-bottom:1px solid var(--line,#e1e8e5);background:transparent;color:inherit;padding:11px 16px;text-align:right;font:inherit;cursor:pointer}
.nc-it:last-child{border-bottom:0}
.nc-it:hover{background:var(--soft,#eef3f1)}
.nc-it > svg{flex:none;margin-top:3px;color:var(--mute,#5d6d68)}
.nc-dot{flex:none;width:8px;height:8px;border-radius:50%;margin-top:7px;background:transparent}
.nc-it.new .nc-dot{background:var(--kc)}
.nc-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.nc-tx b{font-weight:500;font-size:14px}
.nc-it.new .nc-tx b{font-weight:700}
.nc-b{font-size:13px;color:var(--mute,#5d6d68);white-space:pre-line;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.nc-gr{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;border:0;border-top:1px solid var(--line,#e1e8e5);background:var(--soft,#eef3f1);color:var(--kc);padding:8px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.nc-empty{padding:60px 10px;text-align:center;color:var(--mute,#5d6d68);display:grid;gap:10px;justify-items:center}
.nc-ft{display:flex;gap:8px;padding:10px 14px;border-top:1px solid var(--line,#e1e8e5);background:var(--card,#fff);flex:none}
.nc-ft button{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--line,#e1e8e5);background:var(--card,#fff);color:inherit;border-radius:11px;padding:9px;font:inherit;font-size:13.5px;cursor:pointer}
.nc-ft button:disabled{opacity:.45;cursor:default}
.nc-set{padding:14px 16px;overflow-y:auto;flex:1}
.nc-mute{color:var(--mute,#5d6d68);font-size:13px;margin:0 0 10px}
.nc-sw{display:flex;align-items:center;gap:12px;padding:10px 12px;margin-bottom:8px;background:var(--card,#fff);border:1px solid var(--line,#e1e8e5);border-radius:14px;cursor:pointer}
.nc-sw .nc-ic{width:36px;height:36px;border-radius:11px}
.nc-sw span{flex:1}
.nc-sw input{width:20px;height:20px;flex:none}
`;
  document.head.appendChild(st);
}
