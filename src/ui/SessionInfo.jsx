// What a lawyer wrote about a session: the summary of what happened, what the next session needs, and who attended.
import { h } from 'preact';
import { useApp, Icon } from './kit.jsx';

/** The short lines under a session: «المطلوب» on an upcoming one, «ملخص» and who attended on a decided one. */
export function SessionInfo({ s, pad = 0 }) {
  const { idx } = useApp();
  const who = s.att && s.att !== s.h ? idx.hol[s.att]?.name : '';
  if (!s.need && !s.summary && !who) return null;
  return <div style={{ fontSize: 13, display: 'grid', gap: 2, marginTop: 2, paddingInlineStart: pad }}>
    {s.need && s.status !== 'done' && <span class="tag amber" style={{ justifySelf: 'start', whiteSpace: 'normal' }}><Icon name="clipboard-list" size={13} />المطلوب: {s.need}</span>}
    {s.summary && <span class="mute" style={{ whiteSpace: 'pre-line' }}>{s.summary}</span>}
    {who && <span class="mute"><Icon name="user-check" size={13} /> حضرها: {who}</span>}
  </div>;
}
