import { memo, useRef } from 'react'
import type { Node } from '../lib/types'
import { openSheet, useStore } from '../lib/store'
import { isMine, retryOp } from '../lib/sync'
import { RELATION, ago, safeUrl, short } from '../lib/words'
import { fingerprint } from '../lib/identity'
import { mediaUrl } from '../lib/cloud'
import { hap } from '../lib/feel'
import { Avatar, go, Icon, KindTag } from './bits'

/** Links become links; everything else stays plain text. */
export function Body({ text }: { text: string }) {
  return <p className="body" dir="auto">{text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'])/g).map((s, i) => { const u = i % 2 ? safeUrl(s) : null; return u ? <a key={i} href={u.href} target="_blank" rel="noopener noreferrer nofollow">{u.host.replace(/^www\./, '')}{short(u.pathname, 24).replace(/^\/$/, '')}</a> : s })}</p>
}
export function SourceLink({ url }: { url: string }) {
  const u = safeUrl(url); if (!u) return null
  return <a className="sourcelink" href={u.href} target="_blank" rel="noopener noreferrer nofollow"><Icon n="source" s={18} /><span className="grow"><b>{u.host.replace(/^www\./, '')}</b><span className="dim">{short(decodeURI(u.pathname + u.search), 60)}</span></span></a>
}
export function WorkCard({ id }: { id: string }) {
  const w = useStore((s) => s.works[id]); if (!w) return null
  return <button type="button" className="work" onClick={() => { hap(); openSheet({ name: 'work', work: w }) }}>{w.kind === 'image' && w.path ? <img src={mediaUrl(w.path)} alt={w.title || 'Work on Frenzy'} loading="lazy" style={{ aspectRatio: w.ar }} /> : <span className="workph">{w.kind === 'note' ? short(w.body ?? '', 80) : w.kind ?? 'Work'}</span>}<span className="dim small">{w.title || 'Untitled'} by {w.name}</span></button>
}
/** Where a message has got to. Always the truth, always in words. */
export function Delivery({ n }: { n: Node }) {
  const op = useStore((s) => s.ops.find((o) => o.ref === n.id)), uid = useStore((s) => s.uid), peers = useStore((s) => s.peers.length)
  if (op?.failed) return <button type="button" className="state bad" onClick={() => { hap(); retryOp(n.id) }}><Icon n="warn" s={14} />Not sent. {op.failed} Tap to retry</button>
  if (op) return <span className="state"><Icon n="clock" s={14} />{op.fn === 'alive_post' ? !uid || op.owner === null ? 'On this device. Sign in to send' : 'Waiting to send' : 'Change waiting to send'}{peers ? `, shared with ${peers} nearby` : ''}</span>
  if (n.via === 'nearby' || n.via === 'relay') return <span className="state"><Icon n={n.via === 'nearby' ? 'nearby' : 'atlas'} s={14} />{n.via === 'nearby' ? 'Arrived nearby' : 'Through a relay'}, signed {fingerprint(n.key ?? '')}</span>
  return null
}
export const NodeItem = memo(function NodeItem({ n, grouped, onReply, where, plain }: { n: Node; grouped?: boolean; onReply?: (n: Node) => void; where?: boolean; plain?: boolean }) {
  const parent = useStore((s) => (n.parent ? s.nodes[n.parent] : undefined)), topic = useStore((s) => s.topics[n.topic]), el = useRef<HTMLElement>(null)
  const linked = useStore((s) => Object.values(s.links).filter((l) => l.from === n.id || l.to === n.id).length)
  const drag = useRef({ x: 0, y: 0, m: 0, d: 0 }), late = Date.parse(n.at) - Date.parse(n.written) > 600000
  const swipe = onReply && !n.deleted ? {
    onTouchStart: (e: React.TouchEvent) => { drag.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, m: e.touches[0].clientX < 24 ? -1 : 0, d: 0 } },
    onTouchMove: (e: React.TouchEvent) => { const g = drag.current, dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y; if (!g.m && Math.abs(dx) + Math.abs(dy) > 10) g.m = dx > Math.abs(dy) * 1.8 ? 1 : -1; if (g.m === 1) { const was = g.d; g.d = Math.min(72, Math.max(0, dx - 10) * 0.7); el.current!.style.translate = `${g.d}px 0`; if (was < 48 && g.d >= 48) hap('m') } },
    onTouchEnd: () => { const g = drag.current; if (g.m !== 1) return; const a = el.current!; a.animate([{ translate: `${g.d}px 0` }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2,1.2,.4,1)' }); a.style.translate = ''; if (g.d >= 48) onReply(n) },
  } : {}
  if (n.deleted) return <article className="node gone" id={'n-' + n.id}><p className="dim">Deleted by its author</p></article>
  return <article ref={el} className={`node ${grouped ? 'grouped' : ''} ${n.kind}`} id={'n-' + n.id} {...swipe}>
    {!grouped && <a className="who" href={n.author.handle ? `#/p/${n.author.handle}` : undefined} tabIndex={-1} aria-hidden="true"><Avatar p={n.author} /></a>}
    <div className="nodemain">
      {!grouped && <header><b dir="auto">{n.author.name}</b>{n.author.verified && <span className="tick" title="Verified" role="img" aria-label="Verified"><Icon n="check" s={13} /></span>}{isMine(n) && <span className="dim small">You</span>}<time className="dim small" dateTime={n.at} title={new Date(n.at).toLocaleString()}>{ago(n.at)}</time></header>}
      {where && topic && <a className="dim small where" href={`#/t/${encodeURIComponent(n.topic)}`}>in {topic.title}</a>}
      {n.parent && !plain && <button type="button" className={`ref r-${n.relation}`} onClick={() => { hap(); if (parent && !document.getElementById('n-' + n.parent)) go('/i/' + n.parent); else document.getElementById('n-' + n.parent)?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }}><span>{RELATION[n.relation ?? 'reply'].name}</span> <span dir="auto">{parent ? (parent.deleted ? 'a deleted message' : `${parent.author.name}: ${short(parent.body, 70)}`) : 'an earlier message'}</span></button>}
      <KindTag k={n.kind} />
      <Body text={n.body} />
      {n.url && <SourceLink url={n.url} />}{n.post && <WorkCard id={n.post} />}
      <footer>
        {(n.edited || late) && <span className="state">{late ? `Written offline ${ago(n.written)}` : 'Edited'}</span>}<Delivery n={n} />
        {(n.kind !== 'say' || linked > 0) && !plain && <a className="state strong" href={'#/i/' + n.id}>{linked ? `Open, ${linked} connected` : 'Open idea'}</a>}
      </footer>
    </div>
    <button type="button" className="iconbtn nodemore" aria-label={`Options for ${n.author.name}’s message`} onClick={() => { hap(); openSheet({ name: 'node', id: n.id }) }}><Icon n="more" s={20} /></button>
  </article>
})
