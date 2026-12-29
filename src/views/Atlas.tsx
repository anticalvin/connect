import { useEffect, useMemo, useRef, useState } from 'react'
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force'
import { useStore } from '../lib/store'
import { findTopics } from '../lib/find'
import type { Edge, Topic } from '../lib/types'
import { FIELDS, NEARBY, plural } from '../lib/words'
import { calm, hap } from '../lib/feel'
import { Btn, go, Icon, IconBtn, Segments, TopicRow, topicUrl } from '../ui/bits'

interface Dot extends SimulationNodeDatum { t: Topic; r: number; x: number; y: number }
// Fields sit in a tall 2 by 5 arrangement so the whole map fits a phone held upright.
const HOME: Record<string, [number, number]> = { science: [-300, -800], technology: [300, -700], mind: [-300, -330], health: [310, -230], society: [-60, 80], nature: [-360, 430], arts: [300, 400], play: [-330, 840], making: [60, 740], places: [390, 860], other: [0, 1120] }
function layout(topics: Topic[], edges: Edge[]) {
  const dots: Dot[] = topics.map((t, i) => { const [hx, hy] = HOME[t.field] ?? HOME.other, a = i * 2.399, d = 12 * Math.sqrt(i % 40); return { t, r: 5 + Math.min(13, Math.sqrt(t.count) * 1.6), x: hx + Math.cos(a) * d, y: hy + Math.sin(a) * d } })
  const by = new Map(dots.map((d) => [d.t.key, d])), links = edges.filter((e) => by.has(e[0]) && by.has(e[1])).map((e) => ({ source: by.get(e[0])!, target: by.get(e[1])! }))
  forceSimulation(dots).force('charge', forceManyBody().strength(-90).distanceMax(260)).force('hit', forceCollide<Dot>((d) => d.r + 21)).force('link', forceLink(links).distance(64).strength(0.05))
    .force('x', forceX<Dot>((d) => (HOME[d.t.field] ?? HOME.other)[0]).strength(0.16)).force('y', forceY<Dot>((d) => (HOME[d.t.field] ?? HOME.other)[1]).strength(0.16)).stop().tick(180)
  return { dots, by, links }
}
export default function Atlas({ focus }: { focus: string }) {
  const topics = useStore((s) => s.topics), edges = useStore((s) => s.edges), follows = useStore((s) => s.follows), prefs = useStore((s) => s.prefs)
  const [mode, setMode] = useState<'map' | 'list'>('map'), [sel, setSel] = useState<string | null>(focus || null), [q, setQ] = useState(''), aliases = useStore((s) => s.aliases)
  const all = useMemo(() => Object.values(topics).filter((t) => t.key !== NEARBY), [topics])
  const shape = all.map((t) => t.key + t.count).join() + edges.length, graph = useMemo(() => layout(all, edges), [shape])
  const cv = useRef<HTMLCanvasElement>(null), cam = useRef({ x: 0, y: 0, z: 0 }), draw = useRef<() => void>(() => {}), fly = useRef<(k: string) => void>(() => {})
  const near = useMemo(() => new Set(sel ? edges.filter((e) => e[0] === sel || e[1] === sel).flatMap((e) => [e[0], e[1]]) : []), [sel, edges])
  useEffect(() => { if (focus) setSel(focus) }, [focus])
  useEffect(() => {
    const c = cv.current; if (!c || mode !== 'map') return
    const g = c.getContext('2d')!, V = cam.current; let W = 0, H = 0, raf = 0, dead = false
    const css = getComputedStyle(document.documentElement), col = (n: string) => css.getPropertyValue(n).trim()
    const box = () => { let a = 1e9, b = -1e9, d = 1e9, e = -1e9; graph.dots.forEach((n) => { a = Math.min(a, n.x); b = Math.max(b, n.x); d = Math.min(d, n.y); e = Math.max(e, n.y) }); return { cx: (a + b) / 2, cy: (d + e) / 2, w: b - a + 140, h: e - d + 160 } }
    const fields = Object.keys(FIELDS).flatMap((f) => { const l = graph.dots.filter((d) => d.t.field === f); return l.length > 2 ? [[f, { x: l.reduce((a, d) => a + d.x, 0) / l.length, y: Math.min(...l.map((d) => d.y)) - 26 }] as const] : [] })
    const paint = () => {
      raf = 0; if (dead) return; const ink = col('--ink'), dim = col('--dim'), line = col('--line'), live = col('--mine'), bg = col('--bg'); const dpr = Math.min(3, devicePixelRatio || 1); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H)
      const X = (x: number) => (x - V.x) * V.z + W / 2, Y = (y: number) => (y - V.y) * V.z + H / 2, fs = 13 * (prefs.text / 100), font = getComputedStyle(document.body).fontFamily
      g.lineWidth = 1
      for (const l of graph.links) { const on = sel && (l.source.t.key === sel || l.target.t.key === sel); g.strokeStyle = on ? ink : line; const far = l.source.t.field !== l.target.t.field; g.globalAlpha = on ? 1 : sel ? 0.3 : far ? Math.min(0.75, V.z * 0.55) : 1; const x1 = X(l.source.x), y1 = Y(l.source.y), x2 = X(l.target.x), y2 = Y(l.target.y), b = far ? 0.12 : 0; g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo((x1 + x2) / 2 + (y2 - y1) * b, (y1 + y2) / 2 - (x2 - x1) * b, x2, y2); g.stroke() }
      const taken: [number, number, number, number][] = [], fit = (a: number, b: number, w: number, h: number) => { if (taken.some((r) => a < r[0] + r[2] && a + w > r[0] && b < r[1] + r[3] && b + h > r[1])) return false; taken.push([a, b, w, h]); return true }
      const order = [...graph.dots].sort((a, b) => +(b.t.key === sel) - +(a.t.key === sel) || +near.has(b.t.key) - +near.has(a.t.key) || +!!follows[b.t.key] - +!!follows[a.t.key] || b.t.count - a.t.count || a.t.title.length - b.t.title.length)
      const k = Math.max(0.7, Math.min(1.7, V.z)); order.forEach((n) => { const r = n.r * k; taken.push([X(n.x) - r, Y(n.y) - r, r * 2, r * 2]) })
      if (!sel && V.z < 0.95) for (const [f, c] of fields) { // from far away, name the regions first
        const x = X(c.x), y = Y(c.y), s = fs * 1.5; g.font = `680 ${s}px ${font}`; const w = g.measureText(FIELDS[f]).width; g.textAlign = 'center'; taken.push([x - w / 2 - 8, y - s, w + 16, s * 1.5]); g.globalAlpha = 1; g.lineWidth = 8; g.strokeStyle = bg; g.strokeText(FIELDS[f], x, y); g.fillStyle = ink; g.fillText(FIELDS[f], x, y) }
      for (const n of order) {
        const x = X(n.x), y = Y(n.y), r = n.r * k; if (x < -80 || x > W + 80 || y < -30 || y > H + 30) continue
        const mine = !!follows[n.t.key], on = n.t.key === sel; g.globalAlpha = sel && !near.has(n.t.key) && !on ? 0.4 : 1
        g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = mine ? live : n.t.count ? ink : bg; g.fill(); g.lineWidth = 1.5; g.strokeStyle = mine ? live : n.t.count ? ink : dim; g.stroke()
        if (mine && !on) { g.beginPath(); g.arc(x, y, r + 3.5, 0, 7); g.stroke() }
        if (on) { g.beginPath(); g.arc(x, y, r + 6, 0, 7); g.lineWidth = 2; g.strokeStyle = ink; g.stroke() }
        g.font = `${on ? 700 : 500} ${fs}px ${font}`; const w = g.measureText(n.t.title).width; g.textAlign = 'center'
        const room = (on || V.z >= 0.6 || mine || n.t.count > 0 || near.has(n.t.key)) && fit(x - w / 2 - 3, y + r + 3, w + 6, fs + 5); if (on || room) { g.lineWidth = 4; g.strokeStyle = bg; g.strokeText(n.t.title, x, y + r + 4 + fs * 0.85); g.fillStyle = sel && !near.has(n.t.key) && !on ? dim : ink; g.fillText(n.t.title, x, y + r + 4 + fs * 0.85) }
      }
      g.globalAlpha = 1
    }
    draw.current = () => { if (!raf) raf = requestAnimationFrame(paint) }
    const size = () => { const r = c.getBoundingClientRect(), dpr = Math.min(3, devicePixelRatio || 1); W = r.width; H = r.height; c.width = W * dpr; c.height = H * dpr; if (!V.z) { const b = box(); V.x = b.cx; V.y = b.cy; V.z = Math.max(0.42, Math.min(1.1, W / b.w)) } draw.current() }
    const ro = new ResizeObserver(size); ro.observe(c); size(); const look = () => draw.current(); addEventListener('alive-look', look)
    void document.fonts?.ready.then(() => draw.current())
    let anim = 0; const stop = () => { cancelAnimationFrame(anim); anim = 0 }
    const to = (x: number, y: number, z: number) => { stop(); if (calm()) { Object.assign(V, { x, y, z }); return draw.current() } const s = { ...V }, t0 = performance.now(), f = (t: number) => { const p = Math.min(1, (t - t0) / 420), e = 1 - (1 - p) ** 3; V.x = s.x + (x - s.x) * e; V.y = s.y + (y - s.y) * e; V.z = s.z + (z - s.z) * e; draw.current(); if (p < 1 && !dead) anim = requestAnimationFrame(f) }; anim = requestAnimationFrame(f) }
    fly.current = (k) => { const n = graph.by.get(k); if (n) { const z = Math.max(V.z, 1); to(n.x, n.y + 90 / z, z) } }
    if (sel) fly.current(sel)
    const pts = new Map<number, { x: number; y: number }>(); let moved = 0, vx = 0, vy = 0, lt = 0
    const at = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    const zoomAt = (px: number, py: number, z: number) => { z = Math.max(0.25, Math.min(4, z)); V.x += (px - W / 2) * (1 / V.z - 1 / z); V.y += (py - H / 2) * (1 / V.z - 1 / z); V.z = z; draw.current() }
    const down = (e: PointerEvent) => { stop(); c.setPointerCapture(e.pointerId); pts.set(e.pointerId, at(e)); if (pts.size === 1) { moved = 0; vx = vy = 0; lt = e.timeStamp } }
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId); if (!p) return; const n = at(e)
      if (pts.size === 2) { const o = [...pts].find(([i]) => i !== e.pointerId)![1], d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(n.x - o.x, n.y - o.y); V.x -= (n.x - p.x) / 2 / V.z; V.y -= (n.y - p.y) / 2 / V.z; zoomAt((n.x + o.x) / 2, (n.y + o.y) / 2, (V.z * d1) / Math.max(1, d0)); moved = 99 }
      else { const dx = n.x - p.x, dy = n.y - p.y, dt = Math.max(1, e.timeStamp - lt); lt = e.timeStamp; vx = vx * 0.6 + (dx / dt) * 0.4; vy = vy * 0.6 + (dy / dt) * 0.4; moved += Math.hypot(dx, dy); V.x -= dx / V.z; V.y -= dy / V.z; draw.current() }
      pts.set(e.pointerId, n)
    }
    const up = (e: PointerEvent) => {
      const p = pts.get(e.pointerId); if (!p) return; pts.delete(e.pointerId); if (pts.size) return
      if (moved < 8 && e.type === 'pointerup') { const hit = graph.dots.map((n) => ({ n, d: Math.hypot((n.x - V.x) * V.z + W / 2 - p.x, (n.y - V.y) * V.z + H / 2 - p.y) })).sort((a, b) => a.d - b.d)[0]; hap(); setSel(hit && hit.d < 30 + hit.n.r ? hit.n.t.key : null) }
      else if (moved < 99 && !calm() && e.timeStamp - lt < 60) { let l = performance.now(); const f = (t: number) => { const dt = Math.min(40, t - l); l = t; V.x -= (vx * dt) / V.z; V.y -= (vy * dt) / V.z; const k = Math.pow(0.995, dt); vx *= k; vy *= k; draw.current(); if (Math.hypot(vx, vy) > 0.02 && !dead) anim = requestAnimationFrame(f) }; anim = requestAnimationFrame(f) }
    }
    const wheel = (e: WheelEvent) => { e.preventDefault(); stop(); const p = at(e as unknown as PointerEvent); if (e.ctrlKey || !Number.isInteger(e.deltaY) || Math.abs(e.deltaY) >= 100) zoomAt(p.x, p.y, V.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))); else { V.x += e.deltaX / V.z; V.y += e.deltaY / V.z; draw.current() } }
    const key = (e: KeyboardEvent) => { const s = 60 / V.z, m: Record<string, () => void> = { ArrowLeft: () => (V.x -= s), ArrowRight: () => (V.x += s), ArrowUp: () => (V.y -= s), ArrowDown: () => (V.y += s), '+': () => zoomAt(W / 2, H / 2, V.z * 1.25), '=': () => zoomAt(W / 2, H / 2, V.z * 1.25), '-': () => zoomAt(W / 2, H / 2, V.z / 1.25) }; if (m[e.key]) { e.preventDefault(); m[e.key](); draw.current() } }
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('wheel', wheel, { passive: false }); c.addEventListener('keydown', key)
    return () => { dead = true; stop(); cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('alive-look', look); c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); c.removeEventListener('wheel', wheel); c.removeEventListener('keydown', key) }
  }, [graph, follows, mode, sel, near, prefs.theme, prefs.text, prefs.contrast, prefs.easyFont])
  const t = sel ? topics[sel] : null, hits = q ? findTopics({ topics, aliases }, q, 6) : []
  return <div className="atlas"><header className="atlasbar"><h1 className="sr">Atlas</h1><div className="searchbar slim"><Icon n="search" s={19} /><input type="search" placeholder="Find a topic" aria-label="Find a topic in the Atlas" value={q} onChange={(e) => setQ(e.target.value)} /></div><Segments label="View" items={[['map', 'Map'], ['list', 'List']]} value={mode} onPick={setMode} /></header>
    {q && mode === 'map' && <div className="hits rows">{hits.length ? hits.map((x) => <TopicRow key={x.key} t={x} onPick={() => { setQ(''); setSel(x.key) }} />) : <button type="button" className="topicrow" onClick={() => go('/search')}><span className="grow">No match. Search everywhere</span></button>}</div>}
    {mode === 'map' ? <><canvas ref={cv} tabIndex={0} role="img" aria-label={`Map of ${all.length} topics and how they connect. Switch to List for a readable version.`} />
      {!t && <div className="legend" aria-hidden="true"><span><i />Quiet</span><span><i className="on" />Talking</span><span><i className="mine" />Yours</span></div>}
      {t && <div className="card" role="region" aria-label={t.title}><div className="cardtop"><div className="grow"><h2 dir="auto">{t.title}</h2><span className="dim small">{FIELDS[t.field]}. {t.count ? plural(t.count, 'contribution') : 'Nobody has spoken yet'}</span></div><IconBtn n="close" label="Close" onClick={() => setSel(null)} /></div><p dir="auto">{t.description}</p>
        <div className="chips">{[...near].filter((k) => k !== sel && topics[k]).map((k) => <button key={k} type="button" className="chip" onClick={() => { hap(); setSel(k) }}>{topics[k].title}</button>)}</div><Btn look="live" onClick={() => go(topicUrl(t.key))}>Open</Btn></div>}</>
      : <div className="view list">{Object.entries(FIELDS).map(([f, name]) => { const l = (q ? findTopics({ topics, aliases }, q, 100) : all).filter((x) => x.field === f).sort((a, b) => a.title.localeCompare(b.title)); return l.length > 0 && <section key={f}><h2>{name}</h2><div className="rows two">{l.map((x) => <TopicRow key={x.key} t={x} />)}</div></section> })}</div>}
  </div>
}
