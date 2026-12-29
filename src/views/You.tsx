import { useEffect, useState } from 'react'
import { addNodes, openSheet, toast, useStore } from '../lib/store'
import { block, claimGuest, discard, guestOps, retryOp } from '../lib/sync'
import { FRENZY, rpc } from '../lib/cloud'
import type { Node, Person, Work } from '../lib/types'
import { fingerprint } from '../lib/identity'
import { plural, short } from '../lib/words'
import { share } from '../lib/feel'
import { Avatar, back, Btn, Empty, Icon, IconBtn, TopicRow } from '../ui/bits'
import { NodeItem } from '../ui/node'

export function You() {
  const s = useStore(), me = s.me, guests = guestOps(s.ops), writing = s.ops.filter((o) => o.ref && s.nodes[o.ref]), saved = Object.keys(s.saves).map((i) => s.nodes[i]).filter((n) => n && !n.deleted)
  const follows = Object.keys(s.follows).map((k) => s.topics[k]).filter(Boolean)
  return <div className="view"><header className="viewhead row"><h1>You</h1><IconBtn n="gear" label="Settings" onClick={() => openSheet({ name: 'settings' })} /></header>
    {s.uid ? <section className="mecard"><Avatar p={me ?? { id: '', handle: '', name: '?' }} s={64} /><div className="grow"><b className="name">{me?.name || me?.handle || 'Loading your profile'}</b>{me && <span className="dim">@{me.handle}</span>}</div>{me && <Btn className="small" onClick={() => openSheet({ name: 'profile' })}>Edit</Btn>}</section>
      : <section className="mecard col"><b className="name">You’re a guest</b><p className="dim">You can read everything and talk with phones nearby. Sign in to post for everyone. Your Frenzy account works here.</p><div className="btnrow"><Btn look="live" onClick={() => openSheet({ name: 'auth' })}>Sign in or join</Btn><Btn onClick={() => openSheet({ name: 'settings' })}>Set a guest name</Btn></div></section>}
    {me?.bio && <p className="lead" dir="auto">{me.bio}</p>}
    {s.uid && guests.length > 0 && <section className="notice"><p><b>You did {plural(guests.length, 'thing')} before signing in.</b> Post them as {me?.name || 'you'}?</p><div className="btnrow"><Btn look="live" onClick={() => claimGuest(true)}>Post as me</Btn><Btn look="bare" onClick={() => claimGuest(false)}>Keep on this device only</Btn></div></section>}
    {writing.length > 0 && <section><h2>Waiting to send</h2><div className="rows">{writing.map((o) => <div className="topicrow" key={o.seq}><Icon n={o.failed ? 'warn' : 'clock'} s={18} /><span className="grow"><b dir="auto">{short(s.nodes[o.ref!].body || 'A deletion', 60)}</b><span className="dim">{o.failed ?? (s.uid ? 'Sends by itself when the cloud answers' : 'Sends after you sign in')}</span></span>{o.failed && <Btn className="small" onClick={() => retryOp(o.ref!)}>Retry</Btn>}<IconBtn n="bin" label="Discard" onClick={() => discard(o.ref!)} /></div>)}</div></section>}
    {follows.length > 0 && <section><h2>Following</h2><div className="rows two">{follows.map((t) => <TopicRow key={t.key} t={t} />)}</div></section>}
    <section><h2>Saved</h2>{saved.length ? saved.map((n) => <NodeItem key={n.id} n={n} where />) : <p className="dim">Save anything worth returning to from its options menu. Only you can see this.</p>}</section>
    <section className="foot"><p className="dim small">This device signs what you write with key {fingerprint(s.pubkey)}.</p><a className="dim small" href={FRENZY}>Open Frenzy, for art and photography</a></section>
  </div>
}
export function PersonView({ handle }: { handle: string }) {
  const [d, setD] = useState<{ person: Person & { since: string }; nodes: Node[]; works: Work[] } | null | 'none'>(null), blocks = useStore((s) => s.blocks), uid = useStore((s) => s.uid)
  useEffect(() => { rpc<{ person: Person & { since: string }; nodes: Node[]; works: Work[] } | null>('alive_person', { p_handle: handle }).then((r) => { if (r) { r.nodes = r.nodes.map((n) => ({ ...n, via: 'cloud' as const })); addNodes(r.nodes) } setD(r ?? 'none') }).catch(() => setD('none')) }, [handle])
  const bar = <header className="bar"><IconBtn n="back" label="Back" onClick={() => back()} /><div className="grow" />{d && d !== 'none' && <IconBtn n="share" label="Share profile" onClick={async () => { if ((await share(d.person.name, '#/p/' + handle)) === 'copied') toast('Link copied') }} />}</header>
  if (!d) return <div className="view">{bar}<p className="dim center">Loading</p></div>
  if (d === 'none') return <div className="view">{bar}<Empty title="Can’t show this person"><p>They may have changed their handle, or you’re not connected.</p></Empty></div>
  const p = d.person, off = !!blocks[p.id]
  return <div className="view">{bar}<section className="mecard"><Avatar p={p} s={72} /><div className="grow"><h1 className="name">{p.name}</h1><span className="dim">@{p.handle}</span></div></section>{p.bio && <p className="lead" dir="auto">{p.bio}</p>}
    <div className="btnrow">{d.works.length > 0 && <a className="btn line" href={`${FRENZY}#/u/${p.handle}`}>See their work on Frenzy</a>}{uid && uid !== p.id && <Btn look="bare" onClick={() => { block(p, !off); toast(off ? 'Unblocked' : 'Blocked. You won’t see what they write.') }}>{off ? 'Unblock' : 'Block'}</Btn>}</div>
    {!off && <section><h2>What they’ve said</h2>{d.nodes.length ? d.nodes.map((n) => <NodeItem key={n.id} n={n} where />) : <p className="dim">Nothing yet.</p>}</section>}</div>
}
