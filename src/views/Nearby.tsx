import { useEffect, useRef, useState } from 'react'
import { renderSVG } from 'uqr'
import { hangUp, host, join } from '../lib/mesh'
import { setPrefs, toast, useStore } from '../lib/store'
import { NEARBY, plural } from '../lib/words'
import { Avatar, Btn, go, Icon, Sheet, topicUrl } from '../ui/bits'

type Step = { at: 'rest' } | { at: 'show'; code: string; accept: (c: string) => Promise<void>; cancel: () => void } | { at: 'read' } | { at: 'scan-first' } | { at: 'reply'; code: string; cancel: () => void } | { at: 'busy'; text: string }
export default function Nearby({ code }: { code?: string }) {
  const s = useStore(), [step, setStep] = useState<Step>({ at: 'rest' }), [err, setErr] = useState(''), hosted = useRef<Extract<Step, { at: 'show' }> | null>(null), begun = useRef(false)
  const reset = () => { hosted.current?.cancel(); hosted.current = null; if (step.at === 'reply') step.cancel(); setStep({ at: 'rest' }) }
  const fail = (e: unknown) => { reset(); setErr(e instanceof Error ? e.message : 'Something went wrong. Try again.') }
  const done = () => { hosted.current = null; setStep({ at: 'rest' }); go(topicUrl(NEARBY)) }
  const show = async () => { setErr(''); setStep({ at: 'busy', text: 'Making your code' }); try { const h = await host(); const x = { at: 'show' as const, ...h }; hosted.current = x; setStep(x) } catch (e) { fail(e) } }
  const answer = async (offer: string) => { setErr(''); setStep({ at: 'busy', text: 'Reading their code' }); try { const j = await join(offer); setStep({ at: 'reply', code: j.code, cancel: j.cancel }); await j.done; done() } catch (e) { fail(e) } }
  const finish = async (reply: string) => { const h = hosted.current; if (!h) return; setStep({ at: 'busy', text: 'Connecting' }); try { await h.accept(reply); done() } catch (e) { fail(e) } }
  useEffect(() => { if (code && !begun.current) { begun.current = true; history.replaceState(null, '', '#/nearby'); void answer(code) } }, [code])
  const waiting = s.ops.length, relay = { off: 'Off', connecting: 'Connecting', on: 'On', down: 'Can’t reach any relay' }[s.relay]
  return <div className="view nearby"><header className="viewhead"><h1>Nearby</h1><p>Talk to the phones around you with no internet and no signal.</p></header>
    {err && <p className="err box" role="alert">{err}</p>}
    {s.peers.length > 0 ? <section><h2>{plural(s.peers.length, 'device')} connected</h2><div className="rows">{s.peers.map((p) => <div className="topicrow" key={p.id}><Avatar p={{ id: p.id, handle: '', name: p.name }} s={36} /><span className="grow"><b>{p.name}</b><span className="dim">Sharing signed messages</span></span></div>)}</div><div className="btnrow"><Btn look="live" icon="say" onClick={() => go(topicUrl(NEARBY))}>Open the room</Btn><Btn icon="plus" onClick={show}>Add a phone</Btn><Btn look="bare" onClick={() => { hangUp(); toast('Disconnected') }}>Disconnect</Btn></div></section>
      : <section className="pair"><button type="button" className="bigact" onClick={show}><Icon n="nearby" s={30} /><b>Show my code</b><span>Start here on the first phone</span></button><button type="button" className="bigact" onClick={() => { setErr(''); setStep({ at: 'scan-first' }) }}><Icon n="scan" s={30} /><b>Scan a code</b><span>Then this on the second phone</span></button></section>}
    <section className="steps"><h2>How it works</h2><ol><li>Join the same Wi-Fi, or turn on one phone’s hotspot. It doesn’t need internet.</li><li>One phone shows a code. The other scans it and shows a reply code to scan back.</li><li>That’s it. Messages pass from phone to phone, and anyone who joins later gets what they missed.</li></ol><p className="dim">Bluetooth isn’t available to web apps, so this uses local Wi-Fi. Open Alive once while online and it will start without a connection from then on.</p></section>
    <section><h2>How your messages travel</h2><div className="rows routes">
      <div className="topicrow"><span className={`orb ${s.cloud === 'ok' ? 'mine' : ''}`} /><span className="grow"><b>Cloud</b><span className="dim">{s.cloud === 'ok' ? 'Connected' : s.cloud === 'checking' ? 'Checking' : s.cloud === 'offline' ? 'You’re offline' : 'Not answering. Trying again'}{waiting ? `. ${plural(waiting, 'item')} waiting` : ''}</span></span></div>
      <div className="topicrow"><span className={`orb ${s.peers.length ? 'mine' : ''}`} /><span className="grow"><b>Nearby</b><span className="dim">{s.peers.length ? `${plural(s.peers.length, 'device')} connected` : 'No devices connected'}</span></span></div>
      <label className="topicrow"><span className={`orb ${s.relay === 'on' ? 'mine' : ''}`} /><span className="grow"><b>Public relays</b><span className="dim">{relay}. Independent Nostr servers keep topics going if the cloud is down. What you post there is public for good and can’t be deleted.</span></span><input type="checkbox" role="switch" className="switch" checked={s.prefs.relay} onChange={(e) => setPrefs({ relay: e.target.checked })} /></label>
    </div></section>
    {step.at !== 'rest' && <Sheet key={step.at} tall title={step.at === 'show' ? 'Your code' : step.at === 'reply' ? 'Now show them this' : step.at === 'busy' ? step.text : 'Scan'} onClose={reset}>
      {step.at === 'busy' && <p className="center dim" role="status">One moment</p>}
      {step.at === 'show' && <><Qr text={`${location.origin}${location.pathname}#/join/${encodeURIComponent(step.code)}`} /><p className="center">Let the other phone scan this, with Alive or its normal camera.</p><Btn look="live" icon="scan" onClick={() => setStep({ at: 'read' })}>Next: scan their reply</Btn><Copy text={step.code} /></>}
      {step.at === 'reply' && <><Qr text={step.code} /><p className="center">Hold this up to the first phone. This screen moves on when you’re connected.</p><Copy text={step.code} /></>}
      {step.at === 'scan-first' && <Scan hint="Point at the code on the first phone" onCode={answer} />}
      {step.at === 'read' && <Scan hint="Point at the reply on their screen" onCode={finish} />}
    </Sheet>}
  </div>
}
const Qr = ({ text }: { text: string }) => <div className="qr" role="img" aria-label="Connection code" dangerouslySetInnerHTML={{ __html: renderSVG(text, { ecc: 'L', border: 2 }) }} />
const Copy = ({ text }: { text: string }) => <Btn look="bare" icon="copy" onClick={async () => { try { await navigator.clipboard.writeText(text); toast('Code copied') } catch { toast('Couldn’t copy. Use the camera instead.') } }}>No camera? Copy the code</Btn>
function Scan({ onCode, hint }: { onCode: (c: string) => void; hint: string }) {
  const v = useRef<HTMLVideoElement>(null), [no, setNo] = useState(''), [text, setText] = useState('')
  useEffect(() => {
    let dead = false, stream: MediaStream | null = null, timer = 0
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error()
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }); if (dead) return stream.getTracks().forEach((t) => t.stop())
        const el = v.current!; el.srcObject = stream; await el.play(); const { default: jsQR } = await import('jsqr'), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!
        const look = () => { if (dead) return; if (el.videoWidth) { const k = Math.min(1, 720 / Math.max(el.videoWidth, el.videoHeight)); c.width = el.videoWidth * k; c.height = el.videoHeight * k; g.drawImage(el, 0, 0, c.width, c.height); const r = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' }); if (r?.data && /(^|\/)a1~|a1%7E/i.test(r.data)) { dead = true; stream?.getTracks().forEach((t) => t.stop()); return onCode(r.data) } } timer = window.setTimeout(look, 120) }; look()
      } catch { if (!dead) setNo('Alive can’t use the camera. Allow it in your browser’s settings, or paste the code below.') }
    })()
    return () => { dead = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()) }
  }, [])
  return <>{no ? <p className="err box" role="alert">{no}</p> : <><div className="cam"><video ref={v} playsInline muted aria-label="Camera" /></div><p className="center">{hint}</p></>}
    <form className="paste" onSubmit={(e) => { e.preventDefault(); if (text.trim()) onCode(text) }}><input className="field" placeholder="Or paste a code" aria-label="Paste a code" autoCapitalize="none" autoCorrect="off" value={text} onChange={(e) => setText(e.target.value)} /><Btn type="submit" look="solid" disabled={!text.trim()}>Use</Btn></form></>
}
