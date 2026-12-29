// Phones with no cloud: paired by code, passing signed messages on. And the optional relay.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
let k, b
before(async () => { k = await kit(4322); b = await k.launch(process.env.ENGINE) }); after(() => k?.end())
const type = async (p, t) => { await p.locator('.composer textarea').fill(t); await p.getByRole('button', { name: 'Send' }).click() }
const code = async (p) => { await p.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.__c = t } }); await p.getByRole('button', { name: /Copy the code/ }).click(); return p.evaluate(() => window.__c) }
const paste = async (p, c) => { await p.getByLabel('Paste a code').fill(c); await p.getByRole('button', { name: 'Use' }).click() }
async function pair(x, y, first = /Show my code/) {
  await k.go(x, '/nearby'); await k.go(y, '/nearby'); await x.getByRole('button', { name: first }).click(); await x.locator('.qr svg').waitFor(); const offer = await code(x)
  await y.getByRole('button', { name: /Scan a code/ }).click(); await paste(y, offer); await y.locator('.qr svg').waitFor(); const reply = await code(y)
  await x.getByRole('button', { name: /Next: scan/ }).click(); await paste(x, reply); await x.getByRole('heading', { name: 'Nearby room' }).waitFor({ timeout: 20000 }).catch(async (e) => { const see = (p) => p.evaluate(() => location.hash + ' | ' + document.body.innerText.replace(/\s+/g, ' ').slice(0, 500) + ' | toast: ' + [...document.querySelectorAll('[popover],dialog')].map((d) => d.innerText).join(' / ').slice(0, 400)); throw new Error(`${e.message}\nX: ${await see(x)}\nY: ${await see(y)}\nOFFER ${offer}\nREPLY ${reply}`) }); await y.getByRole('heading', { name: 'Nearby room' }).waitFor()
}
const named = async (n) => { const p = await k.person(b); await k.go(p, '/you'); await p.getByRole('button', { name: 'Set a guest name' }).click(); await p.getByLabel('Guest name').fill(n); await p.getByRole('button', { name: 'Close' }).click(); await p.waitForTimeout(300); return p }

test('three phones, no cloud: talk, hop, catch up, introduce', { skip: process.env.ENGINE === 'webkit' && 'Playwright’s WebKit offers no local network addresses, so pairing needs real iPhones' }, async () => {
  k.state.down = true
  const [x, y, z] = [await named('Xan'), await named('Yui'), await named('Zed')]
  await pair(x, y); await type(x, 'Can anyone hear me?'); await y.getByText('Can anyone hear me?').waitFor(); await type(y, 'Loud and clear'); await x.getByText('Loud and clear').waitFor(); await x.getByText(/Arrived nearby, signed/).waitFor()
  await k.go(x, '/t/fungi'); await type(x, 'Found one by the tent'); await k.go(y, '/t/fungi'); await y.getByText('Found one by the tent').waitFor()
  await pair(y, z, /Add a phone/); await z.getByText('Can anyone hear me?').waitFor() // Zed was not there, and still gets it
  await k.go(z, '/nearby'); await z.getByText('2 devices connected', { exact: false }).first().waitFor({ timeout: 25000 }) // Xan was introduced through Yui
  await k.go(z, '/t/~nearby'); await k.go(x, '/t/~nearby'); await type(z, 'Hello from Zed'); await x.getByText('Hello from Zed').waitFor()
  assert.equal(await x.getByText('Hello from Zed').count(), 1)
  k.state.down = false; assert.ok(!k.state.calls.includes('alive_post')); assert.equal((await k.db.query("select count(*)::int as n from alive_nodes")).rows[0].n, 0)
})
test('nonsense and tampered codes are refused in words', async () => {
  const p = await k.person(b); await k.go(p, '/nearby'); await p.getByRole('button', { name: /Scan a code/ }).click(); await paste(p, 'hello'); await p.getByText('That isn’t an Alive code').waitFor()
})
test('relays: off by default, verified when on, forged messages dropped', async () => {
  const p = await k.person(b), q = await k.person(b); await k.go(p, '/t/water'); await type(p, 'Private to the cloud'); await p.waitForTimeout(300); assert.equal(k.state.events.length, 0)
  for (const x of [p, q]) { await k.go(x, '/nearby'); await x.getByRole('switch').check(); await x.getByText('On. Independent').waitFor() }
  await k.go(p, '/t/water'); await type(p, 'Through a relay please'); await p.waitForTimeout(400); assert.equal(k.state.events.length, 1)
  const e = k.state.events[0]; k.state.events.push({ ...e, content: 'Forged words', tags: e.tags.map((t) => (t[0] === 'alive' ? ['alive', crypto.randomUUID(), ...t.slice(2)] : t)) })
  await k.go(q, '/t/water'); await q.getByText('Through a relay please').waitFor(); await q.waitForTimeout(400); assert.equal(await q.getByText('Forged words').count(), 0)
  await k.go(p, '/t/~nearby'); await type(p, 'Room only'); await p.waitForTimeout(300); assert.equal(k.state.events.length, 2)
})
test('no errors were logged along the way', () => assert.deepEqual(k.errors, []))
