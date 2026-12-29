import { useEffect, useMemo, useState } from 'react'
import { get, openSheet, toast, useStore } from '../lib/store'
import { loadIdea, unlink } from '../lib/sync'
import type { Node } from '../lib/types'
import { KIND, RELATION, short } from '../lib/words'
import { share } from '../lib/feel'
import { back, Empty, go, IconBtn } from '../ui/bits'
import { NodeItem } from '../ui/node'
import { Composer } from '../ui/composer'
import { Acts, useTarget } from './Topic'

type Near = { n: Node; how: string; rel: string; link?: string; mine?: boolean }
/** One idea and everything attached to it, whichever topic it came from. */
export function IdeaView({ id }: { id: string }) {
  const nodes = useStore((s) => s.nodes), links = useStore((s) => s.links), blocks = useStore((s) => s.blocks), topics = useStore((s) => s.topics), uid = useStore((s) => s.uid), n = nodes[id], [target, setTarget] = useTarget(), [looked, setLooked] = useState(false)
  useEffect(() => { setLooked(false); loadIdea(id).catch(() => {}).finally(() => setLooked(true)) }, [id])
  const near = useMemo(() => {
    const out: Near[] = []; if (!n) return out
    for (const c of Object.values(nodes)) if (c.parent === id && !c.deleted) out.push({ n: c, rel: c.relation ?? 'reply', how: ({ reply: 'Replies', answers: 'Answers', supports: 'In support', challenges: 'Challenges', builds_on: 'Built on this' })[c.relation ?? 'reply'] })
    if (n.parent && nodes[n.parent]) out.push({ n: nodes[n.parent], rel: n.relation ?? 'reply', how: 'Where it came from' })
    for (const l of Object.values(links)) { const o = nodes[l.from === id ? l.to : l.from]; if ((l.from === id || l.to === id) && o && !o.deleted) out.push({ n: o, rel: l.relation, link: l.id, mine: !!uid && l.by === uid, how: l.relation === 'relates' ? 'Connected ideas' : l.from === id ? `This ${RELATION[l.relation].name.toLowerCase()}` : ({ supports: 'In support', challenges: 'Challenges', builds_on: 'Built on this' })[l.relation] }) }
    return out.filter((x) => !blocks[x.n.author.id]).sort((a, b) => a.n.at.localeCompare(b.n.at))
  }, [n, nodes, links, blocks, id, uid])
  const groups = ['Where it came from', 'Answers', 'In support', 'Challenges', 'Built on this', ...new Set(near.map((x) => x.how).filter((h) => h.startsWith('This '))), 'Connected ideas', 'Replies']
  if (!n || n.deleted) return <div className="view"><header className="bar"><IconBtn n="back" label="Back" onClick={() => back()} /></header><Empty title={n?.deleted ? 'This was deleted' : looked ? 'Can’t find that idea' : 'Finding that idea'}>{looked && <p>{get().cloud === 'ok' ? 'It may have been removed.' : 'It isn’t saved on this device. Try again when you’re connected.'}</p>}</Empty></div>
  return <div className="topic">
    <header className="bar"><IconBtn n="back" label="Back" onClick={() => back('/t/' + n.topic)} /><div className="grow title"><h1>{KIND[n.kind].name}</h1><a className="dim small" href={'#/t/' + encodeURIComponent(n.topic)}>in {topics[n.topic]?.title ?? n.topic}</a></div><IconBtn n="link" label="Connect to another idea" onClick={() => openSheet({ name: 'link', id })} /><IconBtn n="share" label="Share this idea" onClick={async () => { if ((await share(short(n.body, 60), '#/i/' + id)) === 'copied') toast('Link copied') }} /></header>
    <div className="talk"><div className="talkin"><div className="focal"><NodeItem n={n} plain /><Acts n={n} /></div>
      {near.length > 0 && <Web n={n} near={near} />}
      {groups.map((g) => { const l = near.filter((x) => x.how === g); return l.length > 0 && <section key={g}><h2>{g}</h2>{l.map((x) => <div className="withact" key={(x.link ?? '') + x.n.id}><NodeItem n={x.n} plain where={x.n.topic !== n.topic} />{x.mine && <IconBtn n="close" label="Remove this connection" onClick={() => unlink(x.link!)} />}<a className="cover" href={'#/i/' + x.n.id} aria-label={`Open: ${short(x.n.body, 60)}`} /></div>)}</section> })}
      {!near.length && looked && <p className="dim center">Nothing is attached yet. Answer it, challenge it, or connect it to something from another topic.</p>}
    </div></div>
    <Composer key={id} topic={n.topic} target={target} base={{ n, relation: 'reply' }} setTarget={setTarget} />
  </div>
}
/** The same connections, drawn. Screen readers get the list below instead. */
function Web({ n, near }: { n: Node; near: Near[] }) {
  const l = near.slice(0, 8), W = 340, H = 60 + Math.max(110, Math.ceil(l.length / 2) * 52), cy = H / 2, rows = Math.ceil(l.length / 2)
  return <svg className="web" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">{l.map((x, i) => { const left = i % 2 === 0, r = Math.floor(i / 2), y = l.length === 1 ? cy : cy + (r - (rows - 1) / 2) * 52 + (left ? -9 : 9), ex = left ? 104 : W - 104
    return <g key={i} className={`r-${x.rel}`} onClick={() => go('/i/' + x.n.id)}><path d={`M${W / 2} ${cy} C ${left ? W / 2 - 36 : W / 2 + 36} ${cy}, ${left ? ex + 30 : ex - 30} ${y}, ${ex} ${y}`} /><circle cx={ex} cy={y} r="4.500" /><text x={left ? ex - 10 : ex + 10} y={y + 4} textAnchor={left ? 'end' : 'start'}>{short(x.n.body, 16)}</text><rect x={left ? 0 : W / 2 + 30} y={y - 20} width={W / 2 - 30} height="40" fill="transparent" stroke="none" /></g> })}
    <circle className="hub" cx={W / 2} cy={cy} r="15" /><circle className={`core k-${n.kind}`} cx={W / 2} cy={cy} r="6" /></svg>
}
