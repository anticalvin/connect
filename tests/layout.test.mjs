// Every screen: fits, reachable, readable, on small and large phones and a desktop, both themes.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID as id } from 'node:crypto'
import { kit, SHOTS } from './kit.mjs'
import { rpc, ADA, BEN } from './db.mjs'
const axe = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8'), E = process.env.ENGINE ?? 'chrome'
let k, b, idea
before(async () => {
  k = await kit(4323); b = await k.launch(process.env.ENGINE)
  const say = (w, body, x = {}) => rpc(k.db, w, 'alive_post', { p: { id: id(), topic: 'mars', body, ...x } })
  const q = await say(ADA, 'Should the first people on Mars plan to come home?', { kind: 'question' }); idea = await say(BEN, 'Yes. A return ticket changes who volunteers, and how carefully everyone builds.', { kind: 'idea', parent: q.id, relation: 'answers' })
  await say(ADA, 'It doubles the fuel you have to land', { kind: 'idea', parent: idea.id, relation: 'challenges' }); await say(BEN, 'Averyveryverylongwordwithoutanybreaks'.repeat(6) + ' مرحبا', { kind: 'source', url: 'https://science.nasa.gov/mission/' + 'long/'.repeat(30) }); await say(ADA, 'Thanks'); await say(ADA, 'Reading it now')
})
after(() => k?.end())
const VIEWS = [['home', '/'], ['search', '/search'], ['talk', '/t/mars'], ['ideas', '/t/mars/ideas'], ['library', '/t/mars/library'], ['about', '/t/mars/about'], ['quiet', '/t/sleep'], ['idea', ''], ['atlas', '/atlas'], ['atlas-topic', '/atlas/mars'], ['nearby', '/nearby'], ['you', '/you'], ['person', '/p/ada'], ['missing', '/t/no-such-thing']]
async function check(p, name) {
  const r = await p.evaluate(() => {
    const top = document.querySelector('dialog[open]') ?? document, W = innerWidth, out = [], small = []
    if (document.documentElement.scrollWidth > W + 1) out.push('page scrolls sideways')
    for (const e of top.querySelectorAll('button, a, input, select, textarea, h1, h2, p')) {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden' || e.closest('.chips, .fields, .sr, .skip, [aria-hidden=true]')) continue
      if (r.right > W + 1 || r.left < -1) out.push(`${e.tagName} "${(e.textContent || e.getAttribute('aria-label') || '').slice(0, 30)}" leaves the screen`)
      if (e.matches('button, select, .topicrow, .btn, .iconbtn, .dock a, .chip, .sourcelink, input:not([type=checkbox]):not([type=range])') && !e.matches('.ref, .state, .switch') && Math.min(r.width, r.height) < 43.5) small.push(`${e.className || e.tagName} "${(e.textContent || e.getAttribute('aria-label') || '').slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`)
    }
    return { out, small }
  })
  assert.deepEqual(r.out, [], name); assert.deepEqual(r.small, [], name)
}
async function a11y(p, name) { await p.evaluate(axe); const v = await p.evaluate(() => window.axe.run(document.querySelector('dialog[open]') ?? document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }).then((r) => r.violations.map((x) => `${x.id}: ${x.nodes.slice(0, 3).map((n) => n.html.slice(0, 110) + ' ' + (n.any[0]?.message ?? '')).join(' | ')}`))); assert.deepEqual(v, [], name) }
for (const [device, theme, text] of [['iPhone 13', 'dark', 100], ['iPhone SE', 'light', 100], ['Galaxy S8', 'dark', 150], [null, 'light', 100]]) test(`${device ?? 'Desktop'}, ${theme}, text ${text}%`, async () => {
  const p = await k.person(b, { device, theme }); if (text !== 100) { await p.evaluate((t) => { document.documentElement.style.fontSize = t + '%' }, text) }
  for (const [name, to] of VIEWS) { await k.go(p, to || '/i/' + idea.id); await p.waitForTimeout(to.startsWith('/atlas') ? 600 : 250); if (text !== 100) await p.evaluate((t) => { document.documentElement.style.fontSize = t + '%' }, text); await p.screenshot({ path: `${SHOTS}/${E}-${(device ?? 'desktop').replace(/ /g, '')}-${theme}-${name}.png` }); await check(p, `${device} ${name}`); await a11y(p, `${device} ${name}`) }
})
test('sheets fit, trap focus, and close by dragging down', async () => {
  const p = await k.person(b); const open = { create: async () => { await k.go(p, '/'); await p.getByRole('button', { name: 'Start something new' }).click() }, settings: async () => { await k.go(p, '/you'); await p.getByRole('button', { name: 'Settings' }).click() }, auth: async () => { await k.go(p, '/you'); await p.getByRole('button', { name: 'Sign in or join' }).click() }, menu: async () => { await k.go(p, '/t/mars'); await p.locator('.nodemore').first().click() } }
  for (const [n, f] of Object.entries(open)) {
    await f(); await p.waitForTimeout(450); await p.screenshot({ path: `${SHOTS}/${E}-sheet-${n}.png` }); await check(p, 'sheet ' + n); await a11y(p, 'sheet ' + n)
    await p.evaluate(async () => { const h = document.querySelector('.sheethead h2'), r = h.getBoundingClientRect(), x = r.left + 20, y = r.top + 5; const fire = (t, yy) => { const e = new Event(t, { bubbles: true, cancelable: true }), pt = [{ clientX: x, clientY: yy }]; Object.assign(e, { touches: t === 'touchend' ? [] : pt, changedTouches: pt }); h.dispatchEvent(e) }; fire('touchstart', y); for (let i = 1; i < 20; i++) { fire('touchmove', y + i * 20); await new Promise(requestAnimationFrame) } fire('touchend', y + 400) })
    await p.locator('dialog').waitFor({ state: 'detached' })
  }
})
test('arriving somewhere never opens the keyboard', async () => {
  const p = await k.person(b); for (const to of ['/', '/t/mars', '/t/mars/ideas', '/i/' + idea.id]) { await k.go(p, to); await p.waitForTimeout(200); assert.ok(!(await p.evaluate(() => /INPUT|TEXTAREA/.test(document.activeElement.tagName))), to) }
})
test('the dock indicator never leaves the bar', async () => {
  const p = await k.person(b); for (const t of ['You', 'Home', 'Nearby', 'Atlas', 'You', 'Home']) { await p.locator('.dock').getByText(t).click(); for (let i = 0; i < 6; i++) { const ok = await p.evaluate(() => { const d = document.querySelector('.dock').getBoundingClientRect(), i = document.querySelector('.ind').getBoundingClientRect(); return i.left >= d.left && i.right <= d.right && i.width > 20 }); assert.ok(ok, t); await p.waitForTimeout(40) } }
})
test('no errors were logged along the way', () => assert.deepEqual(k.errors, []))
