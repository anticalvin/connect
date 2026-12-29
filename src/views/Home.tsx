import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { openSheet, useStore } from '../lib/store'
import { exact, findNodes, findTopics, subjects, type Subject } from '../lib/find'
import { searchCloud } from '../lib/sync'
import type { Person, Topic } from '../lib/types'
import { FIELDS, NEARBY, slug } from '../lib/words'
import { Avatar, Btn, go, Icon, IconBtn, Mark, TopicRow, topicUrl } from '../ui/bits'
import { NodeItem } from '../ui/node'

export function Home({ searching }: { searching: boolean }) {
  const [q, setQ] = useState(''), box = useRef<HTMLInputElement>(null), scroll = useRef<HTMLDivElement>(null)
  useEffect(() => { if (searching) box.current?.focus() }, [searching])
  return <div className="view" ref={scroll}>
    {!q && !searching && <header className="hometop"><Mark s={34} /><h1>What do you want to talk about?</h1></header>}
    <form className="searchbar" role="search" onSubmit={(e) => { e.preventDefault(); box.current?.blur() }}>
      <Icon n="search" /><input ref={box} type="search" enterKeyHint="search" autoComplete="off" placeholder="Search any subject" aria-label="Search any subject" value={q} onFocus={() => { if (!searching) go('/search') }} onChange={(e) => setQ(e.target.value)} />
      {(q || searching) && <IconBtn n="close" label="Clear search" onClick={() => { setQ(''); go('/') }} />}
    </form>
    {q.trim() ? <Results q={q.trim()} /> : searching ? <Browse /> : <Now />}
  </div>
}
function Now() {
  const s = useStore(), uid = s.uid
  const mine = Object.keys(s.follows).map((k) => s.topics[k]).filter(Boolean).sort((a, b) => s.follows[b.key].unread - s.follows[a.key].unread || (b.last ?? '').localeCompare(a.last ?? ''))
  const replies = s.replies.map((i) => s.nodes[i]).filter((n) => n && !n.deleted && !s.blocks[n.author.id]).slice(0, 3)
  const recent = s.recent.map((i) => s.nodes[i]).filter((n) => n && !n.deleted && !s.blocks[n.author.id]).slice(0, 12)
  return <>
    {replies.length > 0 && <section><h2>Replies to you</h2>{replies.map((n) => <NodeItem key={n.id} n={n} where />)}</section>}
    {mine.length > 0 && <section><h2>Your topics</h2><div className="rows">{mine.slice(0, 8).map((t) => <TopicRow key={t.key} t={t} />)}</div></section>}
    <section><h2>Being talked about</h2>{recent.length ? recent.map((n) => <NodeItem key={n.id} n={n} where />) : <div className="quiet"><p>{s.cloud === 'offline' || s.cloud === 'down' ? 'Recent conversations show up here once you’re connected.' : 'It’s quiet right now. Be the one who starts.'}</p><div className="btnrow"><Btn look="live" icon="question" onClick={() => openSheet({ name: 'create', kind: 'question' })}>Ask a question</Btn><Btn icon="idea" onClick={() => openSheet({ name: 'create', kind: 'idea' })}>Share an idea</Btn></div></div>}</section>
    <Browse />
    {!uid && s.ready && <section className="joinbar"><p><b>Reading is open to everyone.</b> Sign in to talk, follow topics and pick up on another device. A Frenzy account works here too.</p><Btn look="solid" onClick={() => openSheet({ name: 'auth' })}>Sign in or join</Btn></section>}
  </>
}
function Browse() {
  const topics = useStore((s) => s.topics), [f, setF] = useState('science')
  const list = useMemo(() => Object.values(topics).filter((t) => t.field === f && t.key !== NEARBY).sort((a, b) => (b.last ?? '').localeCompare(a.last ?? '') || a.title.localeCompare(b.title)), [topics, f])
  const has = useMemo(() => new Set(Object.values(topics).filter((t) => t.key !== NEARBY).map((t) => t.field)), [topics])
  return <section><h2>Browse</h2><div className="fields" role="radiogroup" aria-label="Field">{Object.entries(FIELDS).filter(([k]) => has.has(k)).map(([k, n]) => <button key={k} type="button" role="radio" aria-checked={k === f} className="chip" onClick={() => setF(k)}>{n}</button>)}</div><div className="rows two">{list.map((t) => <TopicRow key={t.key} t={t} />)}</div></section>
}
function Results({ q }: { q: string }) {
  const s = useStore(), dq = useDeferredValue(q), [people, setPeople] = useState<Person[]>([]), [wiki, setWiki] = useState<Subject[]>([]), [remote, setRemote] = useState<{ q: string; keys: string[]; nodes: string[] }>({ q: '', keys: [], nodes: [] })
  const wikiOn = s.prefs.wiki, here = exact(s, dq)
  useEffect(() => {
    const c = new AbortController(), t = setTimeout(() => {
      searchCloud(dq).then((r) => { if (!c.signal.aborted) { setPeople(r.people); setRemote({ q: dq, keys: r.topics.map((x) => x.key), nodes: r.nodes.map((x) => x.id) }) } }).catch(() => {})
      if (wikiOn && dq.length > 2 && navigator.onLine) subjects(dq, c.signal).then(setWiki).catch(() => {}); else setWiki([])
    }, 280)
    return () => { clearTimeout(t); c.abort() }
  }, [dq, wikiOn])
  const local = useMemo(() => findTopics(s, dq), [s.topics, s.aliases, dq]), found = useMemo(() => findNodes(s, dq), [s.nodes, s.blocks, dq])
  const topics: Topic[] = [...local, ...(remote.q === dq ? remote.keys.filter((k) => !local.some((t) => t.key === k)).map((k) => s.topics[k]).filter(Boolean) : [])]
  const nodes = [...found, ...(remote.q === dq ? remote.nodes.filter((i) => !found.some((n) => n.id === i)).map((i) => s.nodes[i]).filter((n) => n && !s.blocks[n.author.id]) : [])]
  const fresh = wiki.filter((w) => !exact(s, w.title))
  return <div aria-live="polite">
    {topics.length > 0 && <section><h2>Topics</h2><div className="rows">{topics.map((t) => <TopicRow key={t.key} t={t} />)}</div></section>}
    {!here && <section><h2>{topics.length ? 'Not what you meant?' : 'Nobody has started this yet'}</h2>
      <div className="rows">
        {!fresh.some((w) => slug(w.title) === slug(q)) && <button type="button" className="topicrow start" onClick={() => openSheet({ name: 'topic', title: q })}><span className="orb plus"><Icon n="plus" s={16} /></span><span className="grow"><b dir="auto">Start “{q}”</b><span className="dim">Make a place for it. Others will find it by name</span></span></button>}
        {fresh.map((w) => <button key={w.url} type="button" className="topicrow start" onClick={() => openSheet({ name: 'topic', title: w.title, description: w.description, url: w.url })}><span className="orb plus"><Icon n="plus" s={16} /></span><span className="grow"><b dir="auto">Start “{w.title}”</b><span className="dim" dir="auto">{w.description || 'From Wikipedia'}</span></span></button>)}
      </div>{fresh.length > 0 && <p className="dim small">Suggestions come from Wikipedia. You can turn them off in Settings.</p>}</section>}
    {nodes.length > 0 && <section><h2>In conversations</h2>{nodes.map((n) => <NodeItem key={n.id} n={n} where />)}</section>}
    {people.length > 0 && <section><h2>People</h2><div className="rows">{people.map((p) => <a key={p.id} className="topicrow" href={'#/p/' + p.handle}><Avatar p={p} s={32} /><span className="grow"><b>{p.name}</b><span className="dim">@{p.handle}</span></span></a>)}</div></section>}
    {here && <p className="dim small"><a href={'#' + topicUrl(here.key)}>Go to {here.title}</a></p>}
  </div>
}
