import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { get, openSheet, toast, useStore } from '../lib/store'
import { disconnect, enter, follow, isMine, loadOlder, more } from '../lib/sync'
import { listen } from '../lib/relay'
import type { Node, Relation } from '../lib/types'
import { FIELDS, NEARBY, plural, RELATION, safeUrl } from '../lib/words'
import { share } from '../lib/feel'
import { Avatar, back, Btn, Empty, go, Icon, IconBtn, Segments, TopicRow, topicUrl } from '../ui/bits'
import { NodeItem, SourceLink, WorkCard } from '../ui/node'
import { Composer, type Target } from '../ui/composer'

type Tab = 'talk' | 'ideas' | 'library' | 'about'
export const useTarget = () => {
  const [target, setTarget] = useState<Target | null>(null)
  useEffect(() => { const f = (e: Event) => setTarget((e as CustomEvent<Target>).detail); addEventListener('alive-target', f); return () => removeEventListener('alive-target', f) }, [])
  return [target, setTarget] as const
}
export function TopicView({ k, tab: raw }: { k: string; tab: string }) {
  const t = useStore((s) => s.topics[k]), followed = useStore((s) => !!s.follows[k]), here = useStore((s) => s.here), cloud = useStore((s) => s.cloud), room = k === NEARBY
  const tab: Tab = room ? 'talk' : raw === 'ideas' || raw === 'library' || raw === 'about' ? raw : 'talk', [target, setTarget] = useTarget()
  useEffect(() => { const leave = enter(k); listen(k); return () => { leave(); listen(null) } }, [k])
  if (!t) return <div className="view"><header className="bar"><IconBtn n="back" label="Back" onClick={() => back()} /></header><Empty title={cloud === 'checking' ? 'Finding that topic' : 'That topic isn’t here'}><p>{cloud === 'ok' ? 'It may not have been started yet.' : 'It isn’t saved on this device. Try again when you’re connected.'}</p>{cloud === 'ok' && <Btn look="live" onClick={() => openSheet({ name: 'topic', title: k.replace(/-/g, ' ') })}>Start it</Btn>}</Empty></div>
  const reply = (n: Node, relation: Relation = 'reply') => { setTarget({ n, relation }); if (tab !== 'talk' && tab !== 'ideas') go(topicUrl(k)) }
  return <div className="topic">
    <header className="bar"><IconBtn n="back" label="Back" onClick={() => back()} /><div className="grow title"><h1 dir="auto">{t.title}</h1><span className="dim small">{room ? 'Never goes online' : here > 1 ? `${here} here now` : cloud === 'ok' ? t.count ? plural(t.count, 'contribution') : 'Quiet for now' : 'Saved copy'}</span></div>
      {!room && <Btn className="small" look={followed ? 'line' : 'live'} aria-pressed={followed} onClick={() => { follow(k, !followed); if (!get().uid && !followed) toast('Followed on this device. Sign in to keep it everywhere.') }}>{followed ? 'Following' : 'Follow'}</Btn>}
      {!room && <IconBtn n="share" label="Share this topic" onClick={async () => { if ((await share(t.title, '#' + topicUrl(k))) === 'copied') toast('Link copied') }} />}</header>
    {!room && <Segments<Tab> label={t.title} items={[['talk', 'Talk'], ['ideas', 'Ideas'], ['library', 'Library'], ['about', 'About']]} value={tab} onPick={(v) => { history.replaceState(null, '', '#' + topicUrl(k, v === 'talk' ? '' : v)); dispatchEvent(new HashChangeEvent('hashchange')) }} />}
    {tab === 'talk' ? <Talk k={k} reply={reply} /> : tab === 'ideas' ? <Ideas k={k} /> : tab === 'library' ? <Library k={k} /> : <About k={k} />}
    {(tab === 'talk' || tab === 'ideas') && <Composer key={k + tab} topic={k} target={target} setTarget={setTarget} start={tab === 'ideas' ? 'question' : 'say'} />}
  </div>
}
const useNodes = (k: string) => { const nodes = useStore((s) => s.nodes), blocks = useStore((s) => s.blocks); return useMemo(() => Object.values(nodes).filter((n) => n.topic === k && !blocks[n.author.id]).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)), [nodes, blocks, k]) }

function Talk({ k, reply }: { k: string; reply: (n: Node) => void }) {
  const list = useNodes(k), box = useRef<HTMLDivElement>(null), stick = useRef(true), [behind, setBehind] = useState(0), tall = useRef(0), first = useRef(''), last = useRef(''), [busy, setBusy] = useState(false), online = useStore((s) => s.cloud === 'ok')
  useLayoutEffect(() => {
    const b = box.current; if (!b) return
    const f = list[0]?.id ?? '', l = list.at(-1), older = first.current && f !== first.current && l?.id === last.current
    if (older) b.scrollTop += b.scrollHeight - tall.current
    else if (l && l.id !== last.current) { if (stick.current || isMine(l)) b.scrollTop = b.scrollHeight; else setBehind((n) => n + 1) }
    first.current = f; last.current = l?.id ?? ''; tall.current = b.scrollHeight
  }, [list])
  useEffect(() => { const b = box.current; if (!b) return; const r = new ResizeObserver(() => { if (stick.current) b.scrollTop = b.scrollHeight; tall.current = b.scrollHeight }); r.observe(b); if (b.firstElementChild) r.observe(b.firstElementChild); return () => r.disconnect() }, [])
  const older = async () => { if (busy || !more[k] || !list.length) return; setBusy(true); try { await loadOlder(k, list.find((n) => n.via === 'cloud') ?? list[0]) } catch { /* the banner already says why */ } finally { setBusy(false) } }
  const scroll = () => { const b = box.current!; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; if (stick.current && behind) setBehind(0); if (b.scrollTop < 200) void older() }
  let day = ''
  return <div className="talk" ref={box} onScroll={scroll}><div className="talkin" role="log" aria-label="Conversation" aria-live="polite" aria-relevant="additions">
    {more[k] && online && list.length > 0 && <Btn look="bare" onClick={older}>{busy ? 'Loading earlier messages' : 'Earlier messages'}</Btn>}
    {!list.length && <Quiet k={k} />}
    {list.map((n, i) => { const p = list[i - 1], d = new Date(n.at).toDateString(), split = d !== day; day = d
      return <div key={n.id}>{split && <h2 className="day">{new Date(n.at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>}<NodeItem n={n} onReply={reply} grouped={!split && !!p && !p.deleted && p.author.id === n.author.id && Date.parse(n.at) - Date.parse(p.at) < 300000 && n.kind === 'say' && !n.parent} /></div> })}
  </div>{behind > 0 && <button type="button" className="jump" onClick={() => { stick.current = true; box.current!.scrollTo({ top: box.current!.scrollHeight, behavior: 'smooth' }); setBehind(0) }}>{plural(behind, 'new message')}</button>}</div>
}
function Quiet({ k }: { k: string }) {
  const t = useStore((s) => s.topics[k]), room = k === NEARBY, peers = useStore((s) => s.peers.length)
  if (room) return <Empty title={peers ? 'Say hello' : 'Nobody is connected yet'}><p>Messages here go straight to the phones around you.</p>{!peers && <Btn look="live" onClick={() => go('/nearby')}>Connect a phone</Btn>}</Empty>
  return <Empty title="Nobody has spoken here yet"><p dir="auto">{t.description}</p><p className="dim">The first question often decides what a place becomes.</p><div className="btnrow"><Btn look="live" icon="question" onClick={() => openSheet({ name: 'create', topic: k, kind: 'question' })}>Ask the first question</Btn><Btn icon="idea" onClick={() => openSheet({ name: 'create', topic: k, kind: 'idea' })}>Share an idea</Btn></div></Empty>
}
function Ideas({ k }: { k: string }) {
  const all = useNodes(k), list = all.filter((n) => !n.deleted && (n.kind !== 'say' || (n.relation && n.relation !== 'reply'))), ids = new Set(list.map((n) => n.id))
  const kids = useMemo(() => { const m = new Map<string, Node[]>(); list.forEach((n) => { if (n.parent) m.set(n.parent, [...(m.get(n.parent) ?? []), n]) }); return m }, [all])
  const roots = list.filter((n) => !n.parent || !ids.has(n.parent)).reverse()
  return <div className="talk"><div className="talkin">{roots.length ? roots.map((n) => <Branch key={n.id} n={n} kids={kids} depth={0} />) : <Empty title="No ideas yet"><p>Questions, ideas and sources from the conversation gather here, with the answers and challenges attached to them.</p></Empty>}</div></div>
}
function Branch({ n, kids, depth }: { n: Node; kids: Map<string, Node[]>; depth: number }) {
  const c = (kids.get(n.id) ?? []).sort((a, b) => a.at.localeCompare(b.at)), [open, setOpen] = useState(depth < 2)
  const say = (['answers', 'supports', 'challenges', 'builds_on'] as const).map((r) => [r, c.filter((x) => x.relation === r).length] as const).filter((x) => x[1])
  return <div className={`branch d${Math.min(depth, 3)}`}>{depth > 0 && n.relation && <span className={`rel r-${n.relation}`}>{RELATION[n.relation].name}</span>}<NodeItem n={n} plain={depth > 0} /><Acts n={n} />
    {c.length > 0 && <><button type="button" className="fold" aria-expanded={open} onClick={() => setOpen(!open)}><Icon n="next" s={16} />{say.length ? say.map(([r, x]) => plural(x, ({ answers: 'answer', supports: 'in support', challenges: 'challenge', builds_on: 'building on it' })[r], ({ answers: 'answers', supports: 'in support', challenges: 'challenges', builds_on: 'building on it' })[r])).join(', ') : plural(c.length, 'reply', 'replies')}</button>{open && <div className="twigs">{c.map((x) => <Branch key={x.id} n={x} kids={kids} depth={depth + 1} />)}</div>}</>}
  </div>
}
export function Acts({ n }: { n: Node }) {
  const act = (relation: Relation) => dispatchEvent(new CustomEvent('alive-target', { detail: { n, relation } }))
  return <div className="acts">{(n.kind === 'question' ? ['answers', 'builds_on'] as const : ['supports', 'challenges', 'builds_on'] as const).map((r) => <button key={r} type="button" onClick={() => act(r)}>{RELATION[r].act}</button>)}<button type="button" onClick={() => openSheet({ name: 'link', id: n.id })}>Connect</button></div>
}
function Library({ k }: { k: string }) {
  const list = useNodes(k), info = useStore((s) => s.info[k]), saves = useStore((s) => s.saves)
  const src = list.filter((n) => n.url && !n.deleted && safeUrl(n.url)).reverse(), kept = list.filter((n) => saves[n.id] && !n.deleted)
  return <div className="talk"><div className="talkin">
    <Btn icon="plus" onClick={() => openSheet({ name: 'create', topic: k, kind: 'source' })}>Add a source</Btn>
    {src.length > 0 && <section><h2>Sources</h2>{src.map((n) => <div className="src" key={n.id}><SourceLink url={n.url!} /><p dir="auto">{n.body}</p><a className="dim small" href={'#/i/' + n.id}>Added by {n.author.name}. See what it’s attached to</a></div>)}</section>}
    {kept.length > 0 && <section><h2>Saved by you</h2>{kept.map((n) => <NodeItem key={n.id} n={n} />)}</section>}
    {!!info?.works.length && <section><h2>Made on Frenzy</h2><div className="works">{info.works.map((w) => <WorkCard key={w.id} id={w.id} />)}</div></section>}
    {!src.length && !kept.length && !info?.works.length && <Empty title="An empty shelf"><p>Articles, papers, videos and documents people share about this topic are kept here.</p></Empty>}
  </div></div>
}
function About({ k }: { k: string }) {
  const s = useStore(), t = s.topics[k], info = s.info[k], uid = s.uid
  const near = s.edges.filter((e) => e[0] === k || e[1] === k).map((e) => ({ t: s.topics[e[0] === k ? e[1] : e[0]], up: e[2] === 'part_of' && e[0] === k, down: e[2] === 'part_of' && e[1] === k, mine: !!uid && e[3] === uid })).filter((x) => x.t)
  const group = (name: string, l: typeof near) => l.length > 0 && <section><h2>{name}</h2><div className="rows">{l.map((x) => <div className="withact" key={x.t.key}><TopicRow t={x.t} />{x.mine && <IconBtn n="close" label={`Remove connection to ${x.t.title}`} onClick={() => disconnect(k, x.t.key)} />}</div>)}</div></section>
  return <div className="talk"><div className="talkin about">
    <p className="lead" dir="auto">{t.description || 'No description yet.'}</p>
    <p className="dim">{FIELDS[t.field] ?? 'Everything else'}. {t.followers > 0 && `${plural(t.followers, 'person follows', 'people follow')} this.`}{info?.aliases.length ? ` Also known as ${info.aliases.join(', ')}.` : ''}</p>
    <div className="btnrow"><Btn icon="atlas" onClick={() => go('/atlas/' + encodeURIComponent(k))}>See it in the Atlas</Btn><Btn icon="link" onClick={() => openSheet({ name: 'connect', key: k })}>Connect a topic</Btn></div>
    {group('Part of', near.filter((x) => x.up))}{group('Inside this', near.filter((x) => x.down))}{group('Connected', near.filter((x) => !x.up && !x.down))}
    {!!info?.people.length && <section><h2>People here</h2><div className="rows">{info.people.map((p) => <a key={p.id} className="topicrow" href={'#/p/' + p.handle}><Avatar p={p} s={32} /><span className="grow"><b>{p.name}</b><span className="dim">@{p.handle}</span></span></a>)}</div></section>}
  </div></div>
}
