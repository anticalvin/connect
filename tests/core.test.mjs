// Writing, waiting, sending, catching up, and starting with no network at all.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { kit } from './kit.mjs'
let k, b
before(async () => { k = await kit(4321); b = await k.launch(process.env.ENGINE) }); after(() => k?.end())
const type = async (p, t) => { await p.locator('.composer textarea').fill(t); await p.getByRole('button', { name: 'Send' }).click() }
const wake = (p) => p.evaluate(() => dispatchEvent(new Event('online')))

test('a guest writes, signs in, claims it, and someone else reads and answers', async () => {
  const p = await k.person(b), q = await k.person(b, { device: 'Galaxy S8' })
  await k.go(p, '/t/birds'); await type(p, 'Heron on the canal'); await p.getByText('Sign in to send').waitFor()
  await k.signIn(p, 'ada'); await p.getByRole('button', { name: 'Post as me' }).click()
  await k.go(p, '/t/birds'); await p.locator('.node', { hasText: 'Heron' }).getByText('Ada').waitFor()
  await k.go(q, '/t/birds'); await q.getByText('Heron on the canal').waitFor()
  await k.signIn(q, 'ben'); await k.go(q, '/t/birds'); await q.getByRole('button', { name: /Options for Ada/ }).click(); await q.getByRole('button', { name: 'Challenge it' }).click(); await type(q, 'Looked like an egret')
  await q.locator('.idea', { hasText: 'egret' }).waitFor(); await q.waitForTimeout(300); await wake(p); await p.getByText('Looked like an egret').waitFor()
  await k.go(p, '/'); await p.getByText('Replies to you').waitFor()
})
test('the cloud goes away and comes back: nothing lost, nothing doubled', async () => {
  const p = await k.person(b); await k.signIn(p, 'ada'); await k.go(p, '/t/chess')
  k.state.down = true; await type(p, 'Sent into the void'); await type(p, 'Twice'); await p.getByText('Waiting to send').first().waitFor(); await p.locator('.net').waitFor()
  await p.reload(); await p.getByText('Sent into the void').waitFor(); await p.getByText('Waiting to send').first().waitFor()
  k.state.down = false; await wake(p); await p.waitForFunction(() => !document.body.innerText.includes('Waiting to send'))
  const r = await k.db.query("select body from alive_nodes where topic_key='chess' order by created_at"); assert.deepEqual(r.rows.map((x) => x.body), ['Sent into the void', 'Twice'])
  assert.equal(await p.locator('.node').count(), 2)
})
test('starting a topic from search, with a connection, then asking in it', async () => {
  const p = await k.person(b); await k.signIn(p, 'ben'); await k.go(p, '/search'); await p.getByLabel('Search any subject').fill('Lichen'); await p.getByText('Symbiosis of fungi').waitFor(); await p.getByRole('button', { name: /Start “Lichen”/ }).click()
  await p.getByLabel('Find a topic').fill('fung'); await p.getByRole('button', { name: 'Fungi', exact: true }).click(); await p.getByRole('button', { name: 'Start this topic' }).click()
  await p.waitForTimeout(500); const e = await k.db.query("select source, target from alive_edges where 'lichen' in (source, target)"); assert.equal(e.rows.length, 1)
  await p.getByRole('tab', { name: 'Library' }).click(); await p.locator('.src').getByText('en.wikipedia.org').waitFor()
  await p.getByRole('tab', { name: 'About' }).click(); await p.getByRole('link', { name: /Fungi/ }).waitFor()
})
test('edit, delete, save, block and report', async () => {
  const p = await k.person(b); await k.signIn(p, 'ada'); await k.go(p, '/t/poetry'); await type(p, 'Frist line'); await p.waitForTimeout(400)
  const menu = async (n) => { await p.getByRole('button', { name: /Options for Ada/ }).first().click(); await p.getByRole('button', { name: n, exact: true }).click() }
  await menu('Edit'); await p.getByLabel('Your words').fill('First line'); await p.getByRole('button', { name: 'Save' }).click(); await p.getByText('Edited').waitFor()
  await menu('Save'); await k.go(p, '/you'); await p.getByText('First line').waitFor(); await k.go(p, '/t/poetry'); await menu('Delete'); await p.getByRole('button', { name: 'Tap again to delete for good' }).click(); await p.getByText('Deleted by its author').waitFor()
  await p.waitForTimeout(400); assert.equal((await k.db.query("select body from alive_nodes where topic_key='poetry'")).rows[0].body, '')
  const q = await k.person(b); await k.signIn(q, 'ben'); await k.go(q, '/t/coffee'); await type(q, 'Buy my coins'); await q.waitForTimeout(400)
  await k.go(p, '/t/coffee'); await p.getByRole('button', { name: /Options for Ben/ }).click(); await p.getByRole('button', { name: 'Report' }).click(); await p.getByText('Spam or a scam').click(); await p.getByRole('button', { name: 'Send report' }).click()
  await p.waitForTimeout(400); assert.equal((await k.db.query('select * from alive_reports')).rows.length, 1)
  await p.getByRole('button', { name: /Options for Ben/ }).click(); await p.getByRole('button', { name: 'Block Ben' }).click(); await p.getByText('Buy my coins').waitFor({ state: 'detached' })
})
test('opens from cold with no network, reads what it had, and keeps what you write', { skip: process.env.ENGINE === 'webkit' && 'Playwright WebKit cannot serve service workers while offline' }, async () => {
  const p = await k.person(b); await k.go(p, '/t/birds'); await p.getByText('Heron on the canal', { exact: true }).waitFor(); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(700)
  await p.context().setOffline(true); await p.reload(); await p.getByText('Heron on the canal', { exact: true }).waitFor(); await p.getByText('You’re offline').waitFor()
  await type(p, 'Written in a tunnel'); await p.getByText('Written in a tunnel').waitFor(); await k.go(p, '/atlas'); await p.locator('canvas').waitFor(); await k.go(p, '/nearby'); await p.getByRole('button', { name: /Show my code/ }).waitFor()
  await k.go(p, '/search'); await p.getByLabel('Search any subject').fill('soccer'); await p.getByRole('link', { name: /Football/ }).waitFor()
})
test('wrong password and an unreachable sign-in say what to do', async () => {
  const p = await k.person(b); await k.go(p, '/you'); await p.getByRole('button', { name: 'Sign in or join' }).click(); await p.getByLabel('Email').fill('ada@alive.test'); await p.getByLabel('Password').fill('nope-nope'); const s = p.locator('dialog form').getByRole('button', { name: 'Sign in' })
  await s.click(); await p.getByText('don’t match').waitFor(); k.state.down = true; await s.click(); await p.getByText('Can’t reach the sign-in service').waitFor(); k.state.down = false
  await p.getByRole('button', { name: 'New here?' }).click(); await p.getByRole('button', { name: 'Create account' }).click(); await p.getByText('Check your email').waitFor(); await p.getByRole('button', { name: 'Send it again' }).click(); await p.getByText('Sent again').waitFor()
})
test('no errors were logged along the way', () => assert.deepEqual(k.errors, []))
