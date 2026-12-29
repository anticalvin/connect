import { useEffect, useMemo, useState } from 'react'
import { get, openSheet, setPrefs, toast, useStore, type SheetName } from '../lib/store'
import { block, clearDevice, connect, edit, flush, isMine, linkIdeas, loadMe, post, remove, report, save, startTopic } from '../lib/sync'
import { FRENZY, mediaUrl, rpc, sb } from '../lib/cloud'
import { exact, findNodes, findTopics } from '../lib/find'
import type { Kind, LinkRelation, Node, Relation } from '../lib/types'
import { FIELDS, KIND, NEARBY, RELATION, safeUrl, short, slug } from '../lib/words'
import { hap, readAloud, share } from '../lib/feel'
import { exportKey, fingerprint, importKey } from '../lib/identity'
import { Btn, go, Icon, KindTag, Sheet, topicUrl } from '../ui/bits'

export function Sheets() {
  const s = useStore((x) => x.sheet); if (!s) return null
  const shut = () => { if (get().sheet === s) openSheet(null) }, key = s.name + ('id' in s ? s.id : '')
  return { auth: () => <Auth key={key} why={(s as { why?: string }).why} shut={shut} />, password: () => <Password key={key} shut={shut} />, welcome: () => <Profile key={key} first shut={shut} />, profile: () => <Profile key={key} shut={shut} />, settings: () => <Settings key={key} shut={shut} />,
    create: () => <Create key={key} {...(s as Extract<SheetName, { name: 'create' }>)} shut={shut} />, topic: () => <NewTopic key={key} {...(s as Extract<SheetName, { name: 'topic' }>)} shut={shut} />, node: () => <NodeMenu key={key} id={(s as { id: string }).id} shut={shut} />, link: () => <LinkIdea key={key} id={(s as { id: string }).id} shut={shut} />,
    connect: () => <ConnectTopic key={key} k={(s as { key: string }).key} shut={shut} />, report: () => <Report key={key} id={(s as { id: string }).id} shut={shut} />, edit: () => <Edit key={key} id={(s as { id: string }).id} shut={shut} />, work: () => <WorkView key={key} {...(s as Extract<SheetName, { name: 'work' }>)} shut={shut} />, 'follow-only': () => null }[s.name]()
}
type Shut = { shut: () => void }
const Field = ({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) => <label className="lab"><span>{label}</span>{children}{hint && <small className="dim">{hint}</small>}</label>

/* ---------- account ---------- */
function Auth({ why, shut }: Shut & { why?: string }) {
  const [mode, setMode] = useState<'in' | 'up' | 'forgot' | 'sent'>('in'), [email, setEmail] = useState(''), [pw, setPw] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [sent, setSent] = useState<'up' | 'link' | 'forgot'>('up'), cloud = useStore((s) => s.cloud), uid = useStore((s) => s.uid)
  useEffect(() => { if (uid) shut() }, [uid])
  const to = location.origin + location.pathname
  const run = async (kind: 'in' | 'up' | 'link' | 'forgot') => {
    setErr(''); if (!/^\S+@\S+\.\S+$/.test(email)) return setErr('Enter your email address.'); if ((kind === 'in' || kind === 'up') && pw.length < 6) return setErr('Passwords have at least 6 characters.')
    setBusy(true)
    try {
      const a = sb.auth, r = kind === 'in' ? await a.signInWithPassword({ email, password: pw }) : kind === 'up' ? await a.signUp({ email, password: pw, options: { emailRedirectTo: to } }) : kind === 'link' ? await a.signInWithOtp({ email, options: { emailRedirectTo: to } }) : await a.resetPasswordForEmail(email, { redirectTo: to })
      if (r.error) throw r.error
      if (kind !== 'in' && !get().uid && !(r.data as { session?: unknown } | null)?.session) { setSent(kind); setMode('sent') }
      hap('ok')
    } catch (e) {
      const m = (e as Error).message ?? '', st = (e as { status?: number }).status; hap('no')
      setErr(/invalid login/i.test(m) ? 'That email and password don’t match. Check them, or get a sign-in link instead.' : /not confirmed/i.test(m) ? 'Confirm your email first. We can send the link again.' : st === 429 || /rate limit/i.test(m) ? 'Too many emails have gone out just now. Wait a few minutes, then try again.' : !st || st >= 500 || /fetch|network/i.test(m) ? 'Can’t reach the sign-in service. Check your connection and try again.' : m)
      if (/not confirmed/i.test(m)) setSent('up')
    } finally { setBusy(false) }
  }
  const resend = async () => { setBusy(true); const r = sent === 'up' ? await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: to } }) : sent === 'link' ? await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: to } }) : await sb.auth.resetPasswordForEmail(email, { redirectTo: to }); setBusy(false); if (r.error) setErr(r.error.status === 429 ? 'Wait a minute before asking for another email.' : r.error.message); else { setErr(''); toast('Sent again') } }
  if (mode === 'sent') return <Sheet title="Check your email" onClose={shut}><p>We sent a link to <b>{email}</b>. Open it on this device to {sent === 'forgot' ? 'choose a new password' : sent === 'up' ? 'confirm your account' : 'sign in'}.</p>{err && <p className="err" role="alert">{err}</p>}<div className="btnrow"><Btn disabled={busy} onClick={resend}>Send it again</Btn><Btn look="bare" onClick={() => { setMode('in'); setErr('') }}>Back to sign in</Btn></div></Sheet>
  return <Sheet title={mode === 'in' ? 'Sign in' : mode === 'up' ? 'Join Alive' : 'Reset your password'} onClose={shut}>
    <p className="dim">{why ? why + ' ' : ''}{mode === 'forgot' ? 'We’ll email you a link to choose a new one.' : 'One account for Alive and Frenzy.'}</p>
    {(cloud === 'offline' || cloud === 'down') && <p className="err box" role="status">{cloud === 'offline' ? 'You’re offline, so signing in has to wait.' : 'The cloud isn’t answering right now.'} What you write is kept on this device until then.</p>}
    <form onSubmit={(e) => { e.preventDefault(); void run(mode) }}>
      <Field label="Email"><input className="field" type="email" autoComplete="email" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      {mode !== 'forgot' && <Field label="Password" hint={mode === 'up' ? 'At least 6 characters' : undefined}><input className="field" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} /></Field>}
      {err && <p className="err" role="alert">{err}</p>}{/Confirm your email/.test(err) && <Btn look="bare" onClick={resend}>Send the confirmation again</Btn>}
      <Btn type="submit" look="live" className="wide" disabled={busy}>{busy ? 'One moment' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</Btn>
    </form>
    <div className="stackbtns">{mode !== 'forgot' && <Btn className="wide" disabled={busy} onClick={() => run('link')}>Email me a sign-in link</Btn>}<Btn look="bare" onClick={() => { setErr(''); setMode(mode === 'in' ? 'up' : 'in') }}>{mode === 'in' ? 'New here? Create an account' : 'I have an account'}</Btn>{mode === 'in' && <Btn look="bare" onClick={() => { setErr(''); setMode('forgot') }}>Forgot your password?</Btn>}</div>
  </Sheet>
}
function Password({ shut }: Shut) {
  const [pw, setPw] = useState(''), [err, setErr] = useState('')
  return <Sheet title="Choose a new password" onClose={shut}><form onSubmit={async (e) => { e.preventDefault(); if (pw.length < 6) return setErr('Use at least 6 characters.'); const r = await sb.auth.updateUser({ password: pw }); if (r.error) setErr(r.error.message); else { shut(); toast('Password changed') } }}><Field label="New password" hint="At least 6 characters"><input className="field" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>{err && <p className="err" role="alert">{err}</p>}<Btn type="submit" look="live" className="wide">Save password</Btn></form></Sheet>
}
function Profile({ first, shut }: Shut & { first?: boolean }) {
  const me = useStore((s) => s.me), [name, setName] = useState(me?.name ?? ''), [handle, setHandle] = useState(me?.handle ?? ''), [bio, setBio] = useState(me?.bio ?? ''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  return <Sheet title={first ? 'Welcome. How should people know you?' : 'Edit profile'} onClose={shut}><form onSubmit={async (e) => { e.preventDefault(); if (!name.trim()) return setErr('Add a name.'); setBusy(true); try { await rpc('alive_save_profile', { p_name: name, p_handle: handle, p_bio: bio }); await loadMe(); hap('ok'); shut(); toast(first ? 'You’re in' : 'Saved'); void flush() } catch (x) { setErr((x as Error).message) } setBusy(false) }}>
    <Field label="Name"><input className="field" autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field>
    <Field label="Handle" hint="Letters, numbers, dots and underscores. Shared with Frenzy"><input className="field" autoCapitalize="none" autoCorrect="off" autoComplete="username" maxLength={30} value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))} /></Field>
    <Field label="About you"><textarea className="field" rows={3} maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="What could you talk about for hours?" /></Field>
    {err && <p className="err" role="alert">{err}</p>}<Btn type="submit" look="live" className="wide" disabled={busy}>{first ? 'Start talking' : 'Save'}</Btn></form></Sheet>
}

/* ---------- making things ---------- */
function TopicPicker({ onPick, not = [], make }: { onPick: (k: string) => void; not?: string[]; make?: (title: string) => void }) {
  const s = useStore(), [q, setQ] = useState('')
  const list = (q ? findTopics(s, q, 8) : Object.keys(s.follows).map((k) => s.topics[k]).filter(Boolean).slice(0, 8)).filter((t) => !not.includes(t.key))
  return <div className="picker"><input className="field" type="search" placeholder="Find a topic" aria-label="Find a topic" value={q} onChange={(e) => setQ(e.target.value)} /><div className="chips wrap">{list.map((t) => <button type="button" className="chip" key={t.key} onClick={() => { hap(); onPick(t.key); setQ('') }}>{t.title}</button>)}{make && q.trim() && slug(q) && !exact(s, q) && <button type="button" className="chip new" onClick={() => { hap(); make(q.trim()) }}>Start “{q.trim()}”</button>}</div></div>
}
function Create({ topic, kind: k0, shut }: Shut & { topic?: string; kind?: 'question' | 'idea' | 'source' }) {
  const [kind, setKind] = useState<Exclude<Kind, 'say'>>(k0 ?? 'question'), [text, setText] = useState(''), [url, setUrl] = useState(''), [k, setK] = useState(topic ?? ''), [err, setErr] = useState(''), t = useStore((s) => s.topics[k])
  const send = () => {
    const u = url && !/^https?:/i.test(url) ? 'https://' + url.trim() : url.trim()
    if (!text.trim()) return setErr(kind === 'question' ? 'Write your question first.' : 'Write something first.'); if (kind === 'source' && !safeUrl(u)) return setErr('Add the link to your source.'); if (!k) return setErr('Pick where this belongs.')
    post({ topic: k, body: text, kind, url: kind === 'source' ? u : undefined }); hap('ok'); shut(); go(topicUrl(k, kind === 'source' ? 'library' : 'ideas'))
  }
  return <Sheet title="Start something" onClose={shut} tall><div className="kinds big" role="radiogroup" aria-label="What are you adding?">{(['question', 'idea', 'source'] as const).map((x) => <button key={x} type="button" role="radio" aria-checked={x === kind} className={`k-${x}`} onClick={() => { hap(); setKind(x); setErr('') }}><Icon n={x} />{KIND[x].name}</button>)}</div>
    {kind === 'source' && <Field label="Link"><input className="field" type="url" autoCapitalize="none" placeholder="example.com/article" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>}
    <Field label={KIND[kind].hint}><textarea className="field" rows={4} maxLength={4000} dir="auto" value={text} onChange={(e) => { setText(e.target.value); setErr('') }} /></Field>
    <div className="lab"><span>Where does it belong?</span>{t ? <div className="picked"><b dir="auto">{t.title}</b><Btn look="bare" onClick={() => setK('')}>Change</Btn></div> : <TopicPicker onPick={(x) => { setK(x); setErr('') }} make={(title) => { setK(startTopic({ title, description: '', field: 'other' }, [])) }} />}</div>
    {err && <p className="err" role="alert">{err}</p>}<Btn look="live" className="wide" onClick={send}>Post</Btn><Btn look="bare" onClick={() => openSheet({ name: 'topic', title: '' })}>Start a new topic instead</Btn></Sheet>
}
function NewTopic({ title: t0, description: d0 = '', url, shut }: Shut & { title: string; description?: string; url?: string }) {
  const s = useStore(), [title, setTitle] = useState(t0.slice(0, 80)), [desc, setDesc] = useState(d0.slice(0, 280)), [near, setNear] = useState<string[]>([]), [field, setField] = useState('other'), [err, setErr] = useState('')
  const same = exact(s, title), like = useMemo(() => findTopics(s, title, 4).filter((x) => x.key !== same?.key), [title, s.topics])
  return <Sheet title="Start a topic" onClose={shut} tall><form onSubmit={(e) => { e.preventDefault(); if (!slug(title)) return setErr('Give it a name with letters or numbers.'); hap('ok'); const k = startTopic({ title, description: desc.trim(), field }, near, url); shut(); go(topicUrl(k)); if (!get().uid) toast('Kept on this device. Sign in to share it with everyone.') }}>
    <Field label="Subject"><input className="field" maxLength={80} dir="auto" value={title} onChange={(e) => { setTitle(e.target.value); setErr('') }} /></Field>
    {same ? <p className="box">This already exists. <a href={'#' + topicUrl(same.key)} onClick={shut}>Go to {same.title}</a></p> : like.length > 0 && <div className="lab"><span>Is it one of these?</span><div className="chips wrap">{like.map((x) => <a className="chip" key={x.key} href={'#' + topicUrl(x.key)} onClick={shut}>{x.title}</a>)}</div></div>}
    <Field label="What is it about?" hint="One plain sentence helps people know they’re in the right place"><textarea className="field" rows={2} maxLength={280} dir="auto" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
    <Field label="Field"><select className="field" value={field} onChange={(e) => setField(e.target.value)}>{Object.entries(FIELDS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Field>
    <div className="lab"><span>Connect it to</span>{near.length > 0 && <div className="chips wrap">{near.map((k) => <button type="button" className="chip on" key={k} aria-label={`Remove ${s.topics[k].title}`} onClick={() => setNear(near.filter((x) => x !== k))}>{s.topics[k].title}<Icon n="close" s={14} /></button>)}</div>}<TopicPicker not={near} onPick={(k) => setNear([...near, k])} /></div>
    {err && <p className="err" role="alert">{err}</p>}<Btn type="submit" look="live" className="wide" disabled={!!same}>Start this topic</Btn></form></Sheet>
}
function ConnectTopic({ k, shut }: Shut & { k: string }) {
  const t = useStore((s) => s.topics[k]), edges = useStore((s) => s.edges), [rel, setRel] = useState<'related' | 'part_of'>('related'), not = [k, ...edges.filter((e) => e[0] === k || e[1] === k).flatMap((e) => [e[0], e[1]])]
  return <Sheet title={`Connect ${t.title}`} onClose={shut} tall><Field label="How are they connected?"><select className="field" value={rel} onChange={(e) => setRel(e.target.value as 'related')}><option value="related">They relate to each other</option><option value="part_of">{t.title} is part of it</option></select></Field><div className="lab"><span>Which topic?</span><TopicPicker not={not} onPick={(x) => { connect(k, x, rel); toast(`Connected to ${get().topics[x].title}`); shut() }} /></div></Sheet>
}
function LinkIdea({ id, shut }: Shut & { id: string }) {
  const s = useStore(), n = s.nodes[id], [q, setQ] = useState(''), [rel, setRel] = useState<LinkRelation>('relates')
  const list = (q ? findNodes(s, q) : Object.values(s.nodes).filter((x) => x.kind !== 'say' && !x.deleted && x.topic !== NEARBY && !s.blocks[x.author.id]).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 15)).filter((x) => x.id !== id)
  if (!n) return null
  return <Sheet title="Connect ideas" onClose={shut} tall><p className="quote" dir="auto">{short(n.body, 140)}</p><div className="chips wrap" role="radiogroup" aria-label="Relationship">{(['relates', 'supports', 'challenges', 'builds_on'] as const).map((r) => <button type="button" role="radio" aria-checked={r === rel} className="chip" key={r} onClick={() => { hap(); setRel(r) }}>{r === 'relates' ? 'Connects to' : RELATION[r].name}</button>)}</div>
    <input className="field" type="search" placeholder="Find an idea from any topic" aria-label="Find an idea from any topic" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="rows">{list.map((x) => <button type="button" className="topicrow" key={x.id} onClick={() => { linkIdeas(id, x.id, rel); hap('ok'); toast('Connected'); shut(); go('/i/' + id) }}><span className="grow"><KindTag k={x.kind} /><b dir="auto">{short(x.body, 90)}</b><span className="dim">{x.author.name} in {s.topics[x.topic]?.title ?? x.topic}</span></span></button>)}</div>{!list.length && <p className="dim">{q ? 'Nothing on this device matches. Search from Home to look further, then come back.' : 'Ideas you come across will be listed here.'}</p>}</Sheet>
}

/* ---------- one message ---------- */
function NodeMenu({ id, shut }: Shut & { id: string }) {
  const n = useStore((s) => s.nodes[id]), saved = useStore((s) => !!s.saves[id]), uid = useStore((s) => s.uid), [sure, setSure] = useState(false)
  if (!n) return null
  const mine = isMine(n), room = n.topic === NEARBY, target = (relation: Relation) => { shut(); const here = location.hash.startsWith('#' + topicUrl(n.topic)) || location.hash === '#/i/' + id; if (!here) go(n.kind === 'say' ? topicUrl(n.topic) : '/i/' + id); setTimeout(() => dispatchEvent(new CustomEvent('alive-target', { detail: { n, relation } })), here ? 0 : 120) }
  const Row = ({ icon, children, act }: { icon: string; children: string; act: () => void }) => <button type="button" className="menurow" onClick={() => { hap(); act() }}><Icon n={icon} />{children}</button>
  return <Sheet title={n.author.name} onClose={shut}><p className="quote" dir="auto">{short(n.body, 160)}</p>
    <div className="menu"><Row icon="reply" act={() => target('reply')}>Reply</Row>{!room && <>{n.kind === 'question' && <Row icon="check" act={() => target('answers')}>Answer it</Row>}<Row icon="plus" act={() => target('supports')}>Support it</Row><Row icon="hide" act={() => target('challenges')}>Challenge it</Row><Row icon="idea" act={() => target('builds_on')}>Build an idea on it</Row><Row icon="link" act={() => openSheet({ name: 'link', id })}>Connect to another idea</Row></>}</div>
    <div className="menu">{!room && <><Row icon="save" act={() => { save(id, !saved); toast(saved ? 'Removed from saved' : 'Saved'); shut() }}>{saved ? 'Remove from saved' : 'Save'}</Row><Row icon="share" act={async () => { if ((await share(short(n.body, 60), '#/i/' + id)) === 'copied') toast('Link copied'); shut() }}>Share</Row></>}<Row icon="copy" act={() => { void navigator.clipboard?.writeText(n.body).then(() => toast('Text copied')); shut() }}>Copy text</Row>{'speechSynthesis' in window && <Row icon="sound" act={() => { readAloud(`${n.author.name} says: ${n.body}`); shut() }}>Read aloud</Row>}</div>
    <div className="menu">{mine ? <>{n.via === 'cloud' && <Row icon="pen" act={() => openSheet({ name: 'edit', id })}>Edit</Row>}<Row icon="bin" act={() => { if (!sure) return setSure(true); remove(id); shut(); toast(n.key || n.via === 'cloud' ? 'Deleted. Copies already sent to nearby phones or relays may remain.' : 'Deleted') }}>{sure ? 'Tap again to delete for good' : 'Delete'}</Row></>
      : <>{uid && n.via === 'cloud' && <Row icon="flag" act={() => openSheet({ name: 'report', id })}>Report</Row>}<Row icon="hide" act={() => { block(n.author, true); shut(); toast(`You won’t see ${n.author.name} any more`) }}>{`Block ${n.author.name}`}</Row></>}</div></Sheet>
}
function Edit({ id, shut }: Shut & { id: string }) { const n = get().nodes[id] as Node, [t, setT] = useState(n?.body ?? ''); return <Sheet title="Edit" onClose={shut}><Field label="Your words"><textarea className="field" rows={5} maxLength={4000} value={t} onChange={(e) => setT(e.target.value)} /></Field><Btn look="live" className="wide" disabled={!t.trim()} onClick={() => { edit(id, t); shut() }}>Save</Btn></Sheet> }
function Report({ id, shut }: Shut & { id: string }) {
  const [r, setR] = useState(''), [note, setNote] = useState('')
  return <Sheet title="Report this" onClose={shut}><div className="menu" role="radiogroup" aria-label="Reason">{[['spam', 'Spam or a scam'], ['abuse', 'Harassment or hate'], ['danger', 'Someone may be in danger'], ['false', 'Deliberately false'], ['other', 'Something else']].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={r === k} className="menurow" onClick={() => { hap(); setR(k) }}><span className="dot" />{l}</button>)}</div>{r === 'danger' && <p className="box">If someone is in immediate danger, contact local emergency services first.</p>}<Field label="Anything that helps"><textarea className="field" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></Field><Btn look="live" className="wide" disabled={!r} onClick={() => { report(id, r, note); shut(); toast('Reported. Thank you.') }}>Send report</Btn></Sheet>
}
function WorkView({ work: w, shut }: Shut & { work: Extract<SheetName, { name: 'work' }>['work'] }) {
  const k = location.hash.match(/^#\/t\/([^/?]+)/)?.[1], topic = k ? decodeURIComponent(k) : '', [t, setT] = useState('')
  return <Sheet title={w.title || 'Untitled'} onClose={shut} tall><div className="workfull">{w.path && w.kind === 'image' ? <img src={mediaUrl(w.path)} alt={w.title || 'Work on Frenzy'} /> : w.path && w.kind === 'video' ? <video src={mediaUrl(w.path)} controls playsInline /> : <p className="quote">{w.body || 'Open it on Frenzy to see it running.'}</p>}</div><p>{w.caption}</p><p className="dim">By <a href={'#/p/' + w.handle} onClick={shut}>{w.name}</a>. <a href={`${FRENZY}#/u/${w.handle}`}>Open on Frenzy</a></p>
    {topic && topic !== NEARBY && <><Field label="Talk about this work"><textarea className="field" rows={2} maxLength={4000} value={t} onChange={(e) => setT(e.target.value)} /></Field><Btn look="live" className="wide" disabled={!t.trim()} onClick={() => { post({ topic, body: t, post: w.id }); shut(); go(topicUrl(topic)) }}>Post to the conversation</Btn></>}</Sheet>
}

/* ---------- settings ---------- */
function Toggle({ k, label, hint }: { k: 'easyFont' | 'contrast' | 'calm' | 'haptics' | 'relay' | 'wiki'; label: string; hint?: string }) {
  const on = useStore((s) => s.prefs[k])
  return <label className="toggle"><span className="grow">{label}{hint && <small className="dim">{hint}</small>}</span><input type="checkbox" role="switch" className="switch" checked={on} onChange={(e) => { setPrefs({ [k]: e.target.checked }); hap() }} /></label>
}
function Settings({ shut }: Shut) {
  const s = useStore(), p = s.prefs, [key, setKey] = useState(false), [restore, setRestore] = useState(''), [err, setErr] = useState(''), [erase, setErase] = useState(false)
  return <Sheet title="Settings" onClose={shut} tall>
    <section><h3>Reading</h3><Field label="Theme"><select className="field" value={p.theme} onChange={(e) => setPrefs({ theme: e.target.value as 'auto' })}><option value="auto">Match my device</option><option value="dark">Dark</option><option value="light">Light</option></select></Field>
      <Field label={`Text size, ${p.text}%`}><input type="range" min={90} max={160} step={5} value={p.text} onChange={(e) => setPrefs({ text: +e.target.value })} data-nodrag /></Field>
      <Toggle k="easyFont" label="Easier letter shapes" hint="Atkinson Hyperlegible, made for low vision" /><Toggle k="contrast" label="Higher contrast" /><Toggle k="calm" label="Less motion" /><Toggle k="haptics" label="Haptics" /></section>
    <section><h3>Connection</h3><Toggle k="relay" label="Public relays" hint="Also send my posts to independent Nostr servers. They are public for good and can’t be deleted" /><Toggle k="wiki" label="Suggest subjects from Wikipedia" hint="Sends your search words to Wikipedia" />{!s.uid && <Field label="Guest name" hint="Shown to phones nearby"><input className="field" maxLength={40} value={p.guestName} onChange={(e) => setPrefs({ guestName: e.target.value })} /></Field>}</section>
    <section><h3>Signing key</h3><p className="dim">Key {fingerprint(s.pubkey)} signs what you write, so it can travel without a server. Keep the recovery key private: anyone who has it can sign as you.</p>{key ? <p className="keytext">{exportKey()}</p> : <Btn onClick={() => setKey(true)}>Show recovery key</Btn>}
      <form className="paste" onSubmit={async (e) => { e.preventDefault(); try { await importKey(restore); setRestore(''); setErr(''); toast('Key restored') } catch (x) { setErr((x as Error).message) } }}><input className="field" placeholder="Restore from a key" aria-label="Restore from a recovery key" autoCapitalize="none" autoCorrect="off" value={restore} onChange={(e) => setRestore(e.target.value)} /><Btn type="submit" disabled={!restore.trim()}>Restore</Btn></form>{err && <p className="err" role="alert">{err}</p>}</section>
    {Object.keys(s.blocks).length > 0 && <section><h3>Blocked</h3>{Object.entries(s.blocks).map(([id, name]) => <div className="toggle" key={id}><span className="grow">{name}</span><Btn className="small" onClick={() => block({ id, handle: name, name }, false)}>Unblock</Btn></div>)}</section>}
    <section><h3>Your data</h3><p className="dim">Topics and messages are public. Who you follow, what you save and who you block are only visible to you.</p><div className="stackbtns"><Btn onClick={() => { void clearDevice(); toast('Saved copies cleared. Anything unsent was kept.') }}>Clear saved copies on this device</Btn>
      {s.uid && <Btn look="danger" onClick={async () => { if (!erase) return setErase(true); try { await rpc('alive_erase_me'); toast('Everything you wrote in Alive is deleted'); shut(); void loadMe() } catch (x) { toast((x as Error).message) } setErase(false) }}>{erase ? 'Tap again. This can’t be undone' : 'Delete everything I’ve written in Alive'}</Btn>}
      {s.uid && <Btn onClick={async () => { await sb.auth.signOut({ scope: 'local' }); shut(); toast('Signed out') }}>Sign out</Btn>}</div></section>
  </Sheet>
}
