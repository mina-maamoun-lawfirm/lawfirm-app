// The clients' app screens (also used, read-only, by the office app's «how he sees it» preview).
// `data` is the office-written copy portal/{cc}: {name, type, cases[], dues[], fees[], office{}, at}.
import { h } from 'preact';
import { FontQuick, FontSizePick } from '../ui/FontSize.jsx';
import { useEffect, useMemo, useState } from 'preact/hooks';
import './client.css';
import { Icon } from '../ui/kit.jsx';
import { isAndroid, openExternal, setNotifyRoute } from '../ui/platform.js';
import { Bell } from '../ui/Inbox.jsx';
import { KINDS } from '../core/inbox.js';
import { today, fmtDate, fmtDateLong, toArDigits, money } from '../ui/format.js';

const N = (v) => toArDigits(v);
const dn = (d, t) => Math.round((Date.parse(d + 'T12:00:00Z') - Date.parse(t + 'T12:00:00Z')) / 864e5);
const WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const wd = (d) => WD[new Date(d + 'T12:00:00Z').getUTCDay()];
export const whenText = (n) => (n === 0 ? 'اليوم' : n === 1 ? 'غدًا' : n === 2 ? 'بعد يومين' : n < 0 ? `منذ ${N(-n)} ${-n <= 10 ? 'أيام' : 'يومًا'}` : n <= 10 ? `بعد ${N(n)} أيام` : `بعد ${N(n)} يومًا`);
const whenCls = (n) => (n <= 0 ? 'today' : n <= 3 ? 'soon' : '');
const waPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('00') ? d.slice(2) : d.startsWith('0') ? '2' + d : d; };
const STATE = { done: ['مسدد بالكامل', 'ok'], part: ['مسدد جزئيًا', 'warn'], none: ['لم يُسدد بعد', 'bad'], over: ['مسدد بزيادة', 'ok'] };
const LEVEL = { late: ['متأخر', 'bad'], red: ['عاجل', 'bad'], amber: ['قريبًا', 'warn'], calm: ['', ''] };

const Empty = ({ icon, children }) => <div class="cl-empty"><Icon name={icon} size={34} /><div>{children}</div></div>;
const Row = ({ onClick, children }) => (onClick ? <button class="cl-row" onClick={onClick}>{children}</button> : <div class="cl-row">{children}</div>);

export function ClientView({ data, name, logo, onSignOut, onPassword, update, preview, version, onCheckUpdate, inbox }) {
  const [tab, setTab] = useState('home');
  const [updOpen, setUpdOpen] = useState(false), [updMsg, setUpdMsg] = useState('');
  const [later, setLater] = useState(() => { try { return sessionStorage.getItem('cl.updLater') || ''; } catch { return ''; } });
  const canUpd = isAndroid && !preview;
  const check = async () => { setUpdMsg('جاري البحث عن تحديث…'); const u = await onCheckUpdate?.(); setUpdMsg(u ? '' : 'لديك أحدث إصدار من التطبيق'); };
  const hideUpd = () => { try { sessionStorage.setItem('cl.updLater', update?.version || '1'); } catch { /* ignore */ } setLater(update?.version || '1'); };
  const [caseId, setCaseId] = useState(null);
  // a tapped notification (in the center or the phone's own) opens its place
  const openGo = (g) => { if (!g) return; if (g.case) { setTab('cases'); setCaseId(g.case); } else if (g.tab) { setTab(g.tab); setCaseId(null); } };
  useEffect(() => { if (!preview) setNotifyRoute(openGo); });
  const [pw, setPw] = useState(false);
  const t = today();
  const cases = data?.cases || [], fees = data?.fees || [], dues = data?.dues || [], office = data?.office || {};
  const co = data?.type === 'company';
  const ups = useMemo(() => cases.filter((c) => c.next && c.next.d >= t).sort((a, b) => (a.next.d < b.next.d ? -1 : 1)), [cases, t]);
  const owed = fees.reduce((a, f) => a + Math.max(f.rem || 0, 0), 0);
  const nextPay = fees.filter((f) => f.next && f.rem > 0).sort((a, b) => (a.next.d < b.next.d ? -1 : 1))[0];
  const myDues = dues.map((x) => ({ ...x, n: dn(x.date, t) })).sort((a, b) => a.n - b.n);
  const open = cases.find((c) => c.id === caseId);
  const tabs = [['home', 'الرئيسية', 'house'], ['cases', 'قضاياي', 'scale'], ['money', 'حسابي', 'wallet'], ...(co ? [['co', 'شركتي', 'building-2']] : []), ['office', 'المكتب', 'phone']];

  return (
    <div class="cl">
      <div class="cl-top">
        <div class="row1">
          {logo ? <img src={logo} alt="" /> : <span class="logo">م</span>}
          <div style={{ flex: 1 }}><small>{office.name || 'مكتب المحاماة'}</small><h1>أهلًا {name || data?.name || ''}</h1></div>
          {canUpd && <button class="cl-fq cl-ub" aria-label="التحديث" title="التحديث" onClick={() => { setUpdOpen(!updOpen); setUpdMsg(''); }}>{update && <i class="cl-udot" />}<Icon name="refresh-cw" size={18} /></button>}
          {!preview && <Bell inbox={inbox} kinds={KINDS.client} onGo={openGo} cls="cl-fq" size={18} />}
          <FontQuick cls="cl-fq" />
        </div>
      </div>
      <div class="cl-body">
        {canUpd && updOpen && <div class="cl-card cl-updp">
          <b><Icon name="refresh-cw" size={17} /> التحديث</b>
          <div>الإصدار الحالي: <b>{version}</b>{update ? <> · الإصدار الجديد: <b>{update.version}</b></> : null}</div>
          {updMsg && <div class="mute">{updMsg}</div>}
          <div class="cl-updb">{update && <button class="go" onClick={() => openExternal(update.apk)}><Icon name="download" size={16} />تحميل الإصدار الجديد</button>}<button onClick={check}>البحث عن تحديث</button></div>
          {update && <div class="mute" style={{ fontSize: 12 }}>بعد تحميل الملف افتحه واضغط «تحديث»، وبياناتك ستبقى كما هي.</div>}
        </div>}
        {canUpd && update && !updOpen && later !== update.version && <div class="cl-upd"><Icon name="sparkles" size={18} /><span style={{ flex: 1 }}>يوجد إصدار أحدث من التطبيق {update.version}</span><button class="go" onClick={() => openExternal(update.apk)}>تحميل</button><button class="lnk" onClick={hideUpd}>لاحقًا</button></div>}
        {tab === 'home' && Home()}
        {tab === 'cases' && Cases()}
        {tab === 'money' && Money()}
        {tab === 'co' && Company()}
        {tab === 'office' && Office()}
      </div>
      <nav class="cl-tabs">
        {tabs.map(([k, l, i]) => <button key={k} aria-current={tab === k} onClick={() => { setTab(k); setCaseId(null); }}><Icon name={i} size={22} />{l}</button>)}
      </nav>
      {open && <CaseSheet c={open} onClose={() => setCaseId(null)} />}
      {pw && <PasswordSheet onClose={() => setPw(false)} onSave={onPassword} />}
    </div>
  );

  function Home() {
    const first = ups[0];
    return (
      <>
        {!data && <div class="cl-card"><Empty icon="loader">جارٍ تجهيز بياناتك من المكتب، سيظهر كل شيء هنا خلال لحظات.</Empty></div>}
        {first && (
          <button class="cl-hero" style={{ width: '100%', textAlign: 'right', cursor: 'pointer' }} onClick={() => { setTab('cases'); setCaseId(first.id); }}>
            <div class="cl-date"><b>{N(+first.next.d.slice(8, 10))}</b><span>{wd(first.next.d)}</span></div>
            <div style={{ flex: 1 }}>
              <div class="s">جلستك القادمة</div>
              <div class="t">{first.title}</div>
              <div class="s">{[first.next.court || first.court, first.next.circuit && `دائرة ${N(first.next.circuit)}`].filter(Boolean).join(' · ')}</div>
              <span class={'cl-when ' + whenCls(dn(first.next.d, t))}>{whenText(dn(first.next.d, t))} · {fmtDate(first.next.d)}</span>
            </div>
          </button>
        )}
        {data && !first && cases.length > 0 && <div class="cl-card"><Empty icon="calendar-check">لا توجد جلسات قادمة مسجلة حاليًا.</Empty></div>}
        {data && !cases.length && <div class="cl-card"><Empty icon="scale">لا توجد قضايا ظاهرة في حسابك حاليًا. للاستفسار تواصل مع المكتب.</Empty></div>}
        {ups.length > 1 && (
          <div class="cl-card"><h3>جلسات قادمة أخرى</h3>
            {ups.slice(1, 5).map((c) => (
              <Row key={c.id} onClick={() => { setTab('cases'); setCaseId(c.id); }}>
                <div class="g"><div class="t">{c.title}</div><div class="s">{c.court}</div></div>
                <span class={'cl-when ' + whenCls(dn(c.next.d, t))} style={{ margin: 0 }}>{fmtDate(c.next.d)}</span>
              </Row>
            ))}
          </div>
        )}
        {fees.length > 0 && (
          <button class="cl-card" style={{ width: '100%', textAlign: 'right', cursor: 'pointer' }} onClick={() => setTab('money')}>
            <h3>حسابي</h3>
            <div class="cl-row" style={{ border: 0, padding: 0 }}>
              <div class="g"><div class="s">المتبقي من الأتعاب</div><div class="t num" style={{ fontSize: 20, color: owed > 0 ? 'var(--cbad)' : 'var(--cok)' }}>{money(owed)} ج.م</div></div>
              {nextPay && <div style={{ textAlign: 'left' }}><div class="s">القسط القادم</div><div class="t">{fmtDate(nextPay.next.d)}</div><div class="s num">{money(nextPay.next.amt)} ج.م</div></div>}
            </div>
          </button>
        )}
        {co && myDues.filter((x) => x.level !== 'calm').length > 0 && (
          <div class="cl-card"><h3>مواعيد شركتي القريبة</h3>
            {myDues.filter((x) => x.level !== 'calm').slice(0, 3).map((x, i) => <DueRow key={i} x={x} />)}
          </div>
        )}
        {data?.at && <div class="mute" style={{ textAlign: 'center', fontSize: 12.5, marginTop: 14 }}>آخر تحديث من المكتب: {fmtDate(new Date(data.at).toISOString().slice(0, 10))}</div>}
      </>
    );
  }

  function Cases() {
    if (!cases.length) return <div class="cl-card"><Empty icon="scale">لا توجد قضايا ظاهرة في حسابك حاليًا.</Empty></div>;
    return (
      <div class="cl-card">
        {cases.map((c) => (
          <Row key={c.id} onClick={() => setCaseId(c.id)}>
            <div class="g">
              <div class="t">{c.title}</div>
              <div class="s">{[c.court, c.opp && `ضد ${c.opp}`].filter(Boolean).join(' · ')}</div>
              <div style={{ marginTop: 4 }}><span class={'cl-tag ' + (c.status === 'open' || c.status === 'reserved' ? '' : c.status === 'closed' ? '' : 'warn')}>{c.statusText}</span>{c.next && c.next.d >= t && <span class={'cl-when ' + whenCls(dn(c.next.d, t))} style={{ margin: 0, marginInlineStart: 6 }}>جلسة {fmtDate(c.next.d)}</span>}</div>
            </div>
            <Icon name="chevron-left" size={18} />
          </Row>
        ))}
      </div>
    );
  }

  function Money() {
    if (!fees.length) return <div class="cl-card"><Empty icon="wallet">لا توجد بيانات مالية معروضة حاليًا. للاستفسار تواصل مع المكتب.</Empty></div>;
    return (
      <>
        {fees.length > 1 && <div class="cl-card"><div class="s mute">إجمالي المتبقي</div><div class="num" style={{ fontSize: 24, fontWeight: 700, color: owed > 0 ? 'var(--cbad)' : 'var(--cok)' }}>{money(owed)} ج.م</div></div>}
        {fees.map((f, i) => {
          const pct = f.due > 0 ? Math.max(0, Math.min(100, (f.paid / f.due) * 100)) : f.paid > 0 ? 100 : 0;
          const [st, sc] = STATE[f.state] || ['', ''];
          return (
            <div class="cl-card" key={i}>
              <div class="cl-row" style={{ border: 0, padding: 0 }}><div class="g"><h3 style={{ margin: 0 }}>{f.label}</h3>{f.d && <div class="s mute">منذ {fmtDate(f.d)}</div>}</div><span class={'cl-tag ' + sc}>{st}</span></div>
              <div class="cl-bar"><i style={{ width: pct + '%' }} /></div>
              <div class="cl-kv">
                <div><b class="num">{money(f.sub ? f.due : f.agreed)}</b><span>{f.sub ? 'المستحق حتى الآن' : 'الأتعاب المتفق عليها'}</span></div>
                <div><b class="num">{money(f.paid)}</b><span>المسدد</span></div>
                <div class={'rem' + (f.rem <= 0 ? ' zero' : '')}><b class="num">{money(Math.abs(f.rem))}</b><span>{f.rem < 0 ? 'زيادة' : 'المتبقي'}</span></div>
              </div>
              {f.ded > 0 && <div class="s mute" style={{ marginTop: 8 }}>تخصم من الأتعاب مصروفات القضية: <span class="num">{money(f.ded)}</span> ج.م</div>}
              {f.inst.length > 0 && <><div class="cl-sec" style={{ marginInline: 0 }}>الأقساط</div>
                {f.inst.map((x, j) => {
                  const n = dn(x.d, t);
                  return <Row key={j}><div class="g"><div class="t num">{money(x.amt)} ج.م</div><div class="s">{fmtDate(x.d)}</div></div>{x.covered ? <span class="cl-tag ok">مسدد</span> : n < 0 ? <span class="cl-tag bad">متأخر</span> : <span class={'cl-tag ' + (n <= 7 ? 'warn' : '')}>{whenText(n)}</span>}</Row>;
                })}</>}
              {f.pays.length > 0 && <><div class="cl-sec" style={{ marginInline: 0 }}>الدفعات المسددة</div>
                {f.pays.slice(0, 8).map((p, j) => <Row key={j}><div class="g"><div class="s">{fmtDate(p.d)}</div></div><b class="num">{money(p.amt)} ج.م</b></Row>)}</>}
            </div>
          );
        })}
      </>
    );
  }

  function Company() {
    return (
      <div class="cl-card"><h3>مواعيد شركتي</h3>
        {!myDues.length ? <Empty icon="calendar-check">لا توجد مواعيد مسجلة للشركة حاليًا.</Empty> : myDues.map((x, i) => <DueRow key={i} x={x} />)}
        <div class="mute" style={{ fontSize: 12.5, marginTop: 10 }}>هذه المواعيد يتابعها المكتب، وسنتواصل معك قبل كل موعد.</div>
      </div>
    );
  }

  function Office() {
    const tel = String(office.phone || '').replace(/[^\d+]/g, '');
    return (
      <>
        <div class="cl-card">
          <h3>{office.name || 'المكتب'}</h3>
          {office.address && <div class="cl-row" style={{ border: 0 }}><Icon name="map-pin" size={18} /><div class="g">{office.address}</div></div>}
          <div class="cl-grid" style={{ marginTop: 6 }}>
            {tel ? <a class="cl-btn pri" href={'tel:' + tel}><Icon name="phone" size={18} />اتصال</a> : <span />}
            {tel ? <a class="cl-btn wa" href={'https://wa.me/' + waPhone(tel)} target="_blank" rel="noopener"><Icon name="message-circle" size={18} />واتساب</a> : <span />}
          </div>
          {office.address && <a class="cl-btn full" style={{ marginTop: 10 }} href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(office.address)} target="_blank" rel="noopener"><Icon name="map" size={18} />الاتجاهات على الخريطة</a>}
          {!tel && !office.address && <div class="mute">بيانات التواصل غير متاحة بعد.</div>}
        </div>
        {!preview && (
          <div class="cl-card">
            <h3>حسابي على التطبيق</h3>
            <button class="cl-btn full" onClick={() => setPw(true)}><Icon name="key-round" size={18} />تغيير كلمة السر</button>
            <button class="cl-btn full" style={{ marginTop: 10 }} onClick={onSignOut}><Icon name="log-out" size={18} />تسجيل الخروج</button>
            <div style={{ marginTop: 14 }}><div class="s mute" style={{ marginBottom: 6 }}>حجم الخط</div><FontSizePick segClass="cl-seg" /></div>
            <div class="mute" style={{ textAlign: 'center', fontSize: 12, marginTop: 10 }}>إصدار التطبيق {version}</div>
          </div>
        )}
      </>
    );
  }
}

function DueRow({ x }) {
  const [lv, cls] = LEVEL[x.level] || ['', ''];
  return (
    <Row>
      <div class="g"><div class="t">{x.label}</div><div class="s">{fmtDateLong(x.date)} · {whenText(x.n)}</div></div>
      {lv && <span class={'cl-tag ' + cls}>{lv}</span>}
    </Row>
  );
}

function Sheet({ title, onClose, children }) {
  return (
    <div class="cl-sheet">
      <div class="bar"><button onClick={onClose} aria-label="رجوع"><Icon name="arrow-right" size={22} /></button><h2>{title}</h2></div>
      <div class="in">{children}</div>
    </div>
  );
}

function CaseSheet({ c, onClose }) {
  const t = today();
  const hasNext = c.next && c.next.d >= t;
  return (
    <Sheet title={c.title} onClose={onClose}>
      <div class="cl-card">
        <div class="cl-row" style={{ border: 0, padding: 0 }}><div class="g"><div class="t">{c.title}</div><div class="s">{[c.kind, c.degree].filter(Boolean).join(' · ')}</div></div><span class="cl-tag">{c.statusText}</span></div>
        <div class="cl-row"><Icon name="landmark" size={18} /><div class="g">{[c.court, c.circuit && `دائرة ${N(c.circuit)}`].filter(Boolean).join(' · ') || 'المحكمة غير مسجلة'}</div></div>
        {(c.role || c.opp) && <div class="cl-row"><Icon name="users" size={18} /><div class="g"><div class="s">صفتك: {c.role || '—'}</div>{c.opp && <div>الخصم: {c.opp}{c.oppRole ? ` (${c.oppRole})` : ''}</div>}</div></div>}
        {c.subject && <div class="cl-row"><Icon name="file-text" size={18} /><div class="g">{c.subject}</div></div>}
      </div>
      {hasNext && (
        <div class="cl-hero">
          <div class="cl-date"><b>{N(+c.next.d.slice(8, 10))}</b><span>{wd(c.next.d)}</span></div>
          <div style={{ flex: 1 }}><div class="s">الجلسة القادمة</div><div class="t">{fmtDateLong(c.next.d)}</div>
            <div class="s">{[c.next.court, c.next.circuit && `دائرة ${N(c.next.circuit)}`].filter(Boolean).join(' · ')}</div>
            <span class={'cl-when ' + whenCls(dn(c.next.d, t))}>{whenText(dn(c.next.d, t))}</span></div>
        </div>
      )}
      <div class="cl-card"><h3>سجل الجلسات</h3>
        {!c.history.length ? <div class="mute">لا توجد جلسات سابقة مسجلة.</div> : (
          <div class="cl-tl">{c.history.map((x, i) => <div key={i} class={x.neutral ? 'nu' : ''}><div class="d">{fmtDateLong(x.d)}</div><div>{x.text}</div></div>)}</div>
        )}
      </div>
    </Sheet>
  );
}

function PasswordSheet({ onClose, onSave }) {
  const [o, setO] = useState(''), [n, setN] = useState(''), [n2, setN2] = useState(''), [err, setErr] = useState(''), [ok, setOk] = useState(false), [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault(); setErr('');
    if (n.length < 6) return setErr('كلمة السر الجديدة لا تقل عن ٦ خانات');
    if (n !== n2) return setErr('كلمتا السر غير متطابقتين');
    setBusy(true);
    try { await onSave(o, n); setOk(true); } catch (x) { setErr(/wrong|invalid|credential/.test(x?.code || '') ? 'كلمة السر الحالية غير صحيحة' : 'تعذر التغيير، تأكد من الاتصال وحاول مرة أخرى'); }
    setBusy(false);
  };
  return (
    <Sheet title="تغيير كلمة السر" onClose={onClose}>
      {ok ? <div class="cl-card"><Empty icon="circle-check">تم تغيير كلمة السر.</Empty><button class="cl-btn pri full" onClick={onClose}>تم</button></div> : (
        <form class="cl-card" onSubmit={go} style={{ display: 'grid', gap: 10 }}>
          {[['كلمة السر الحالية', o, setO], ['كلمة السر الجديدة', n, setN], ['تأكيد كلمة السر الجديدة', n2, setN2]].map(([l, v, s]) => (
            <label key={l} style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 600, color: 'var(--cmute)' }}>{l}
              <input type="password" value={v} onInput={(e) => s(e.target.value)} style={{ border: '1.5px solid var(--cline)', borderRadius: 12, padding: '11px 12px', fontSize: 16, direction: 'ltr' }} /></label>
          ))}
          {err && <div class="cl-note" style={{ background: '#fde8e4', borderColor: '#f5c2b9', color: '#a3321f' }}>{err}</div>}
          <button class="cl-btn pri full" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
        </form>
      )}
    </Sheet>
  );
}
