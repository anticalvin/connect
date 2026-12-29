import { useEffect, useRef, useState } from 'react'
import type { Kind, Node, Relation } from '../lib/types'
import { post } from '../lib/sync'
import { KIND, RELATION, NEARBY, safeUrl, short } from '../lib/words'
import { hap } from '../lib/feel'
import { useStore } from '../lib/store'
import { Icon, IconBtn } from './bits'

export interface Target { n: Node; relation: Relation }
const drafts = new Map<string, string>()
const hold = (e: React.MouseEvent) => e.preventDefault() // keep the keyboard up while tapping these
const fixUrl = (u: string) => (u && !/^https?:\/\//i.test(u) ? 'https://' + u : u).trim()
export function Composer({ topic, target: picked, base = null, setTarget, onSent, start = 'say' }: { topic: string; target: Target | null; base?: Target | null; setTarget: (t: Target | null) => void; onSent?: (n: Node) => void; start?: Kind }) {
  const [text, setText] = useState(drafts.get(topic) ?? ''), [kind, setKind] = useState<Kind>(start), [url, setUrl] = useState(''), [err, setErr] = useState(''), target = picked ?? base
  const area = useRef<HTMLTextAreaElement>(null), offline = useStore((s) => s.cloud === 'offline' || s.cloud === 'down')
  useEffect(() => { drafts.set(topic, text); const a = area.current; if (a) { a.style.height = 'auto'; a.style.height = Math.min(a.scrollHeight, 180) + 'px' } }, [text, topic])
  useEffect(() => { if (picked) area.current?.focus() }, [picked]) // only when someone chose to reply; never on arrival
  const idea = target && target.relation !== 'reply', send = () => {
    if (!text.trim()) return area.current?.focus()
    const u = fixUrl(url); if (kind === 'source' && !safeUrl(u)) { setErr('Add the link to your source, like example.com/article'); hap('no'); return }
    const n = post({ topic, body: text, kind: idea && kind === 'say' ? 'idea' : kind, url: kind === 'source' ? u : undefined, parent: target?.n.id, relation: target?.relation })
    hap('ok'); setText(''); setUrl(''); setErr(''); setKind('say'); setTarget(null); onSent?.(n)
  }
  const kinds: Kind[] = target ? ['say', 'idea', 'source'] : ['say', 'question', 'idea', 'source']
  return <div className="composer">
    {target && <div className="replying"><span className="grow"><b>{target.relation === 'reply' ? 'Reply to ' : `${RELATION[target.relation].act}: `}{target.n.author.name}</b><span className="dim" dir="auto">{short(target.n.body, 60)}</span></span>{picked && <IconBtn n="close" label="Cancel reply" onClick={() => setTarget(null)} />}</div>}
    {topic !== NEARBY && !idea && <div className="kinds" role="radiogroup" aria-label="What are you adding?">{kinds.map((k) => <button key={k} type="button" role="radio" aria-checked={k === kind} className={`k-${k}`} onMouseDown={hold} onClick={() => { hap(); setKind(k); setErr(''); area.current?.focus() }}><Icon n={k} s={17} />{KIND[k].verb}</button>)}</div>}
    {kind === 'source' && <input className="field" type="url" inputMode="url" autoCapitalize="none" placeholder="Link to the source" aria-label="Link to the source" value={url} onChange={(e) => { setUrl(e.target.value); setErr('') }} aria-invalid={!!err} />}
    {err && <p className="err" role="alert">{err}</p>}
    <div className="composerow">
      <textarea ref={area} rows={1} maxLength={4000} dir="auto" placeholder={target ? `${RELATION[target.relation].act}…` : offline ? `${KIND[kind].hint}. It sends when you’re back` : KIND[kind].hint} aria-label={KIND[kind].hint} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); send() } }} />
      <button type="button" className="send" aria-label="Send" onMouseDown={hold} disabled={!text.trim()} onClick={send}><Icon n="send" /></button>
    </div>
    {text.length > 3700 && <p className="dim small">{4000 - text.length} characters left</p>}
  </div>
}
