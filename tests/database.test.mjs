import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID as id } from 'node:crypto'
import { makeDb, as, rpc, ADA, BEN, CY } from './db.mjs'
let db
before(async () => { db = await makeDb() })
const say = (who, body, x = {}) => rpc(db, who, 'alive_post', { p: { id: id(), topic: 'mars', body, ...x } })

test('visitors can read but never write', async () => {
  const a = await rpc(db, null, 'alive_atlas')
  assert.ok(a.topics.length > 100 && a.edges.length > 100)
  assert.equal((await rpc(db, null, 'alive_topic', { p_key: 'mars' })).topic.title, 'Mars')
  for (const [f, v] of [['alive_talk', { p_topic: 'mars' }], ['alive_since', { p_topic: 'mars', p_since: '2020-01-01' }], ['alive_ideas', { p_topic: 'mars' }], ['alive_search', { p_q: 'robot' }], ['alive_recent', {}], ['alive_person', { p_handle: 'ada' }], ['alive_works', { p_ids: [id()] }], ['alive_idea', { p_id: id() }]]) await rpc(db, null, f, v)
  await assert.rejects(say(null, 'hi'), /permission denied/)
  await assert.rejects(rpc(db, null, 'alive_me'), /permission denied/)
  await assert.rejects(as(db, null, `insert into alive_nodes (id, topic_key, body) values ('${id()}','mars','x')`), /permission denied/)
  await assert.rejects(as(db, null, 'select * from alive_follows'), /permission denied/)
})
test('nobody can write as someone else or forge protected fields', async () => {
  await assert.rejects(as(db, BEN, `insert into alive_nodes (id, topic_key, author, body) values ('${id()}','mars','${ADA}','x')`), /permission denied/)
  await assert.rejects(as(db, BEN, `update alive_topics set node_count = 999 where key='mars'`), /permission denied/)
  await assert.rejects(as(db, BEN, `update alive_nodes set author='${ADA}'`), /permission denied/)
  await assert.rejects(as(db, BEN, 'select * from alive_bans'), /permission denied/)
  await assert.rejects(as(db, BEN, `select alive_count_node()`), /permission denied|trigger/)
  await assert.rejects(rpc(db, BEN, 'alive_describe_topic', { p_key: 'mars', p_description: 'mine', p_field: 'other' }), /Only the person/)
})
test('sending twice makes one message, and counts stay right', async () => {
  const m = { id: id(), topic: 'chess', body: 'Same message' }
  await rpc(db, ADA, 'alive_post', { p: m }); await rpc(db, ADA, 'alive_post', { p: m })
  assert.equal((await rpc(db, null, 'alive_talk', { p_topic: 'chess' })).nodes.length, 1)
  assert.equal((await rpc(db, null, 'alive_topic', { p_key: 'chess' })).topic.count, 1)
  await assert.rejects(rpc(db, BEN, 'alive_post', { p: m }), /already in use/)
  await rpc(db, BEN, 'alive_delete', { p_id: m.id })
  assert.equal((await rpc(db, null, 'alive_talk', { p_topic: 'chess' })).nodes[0].deleted, false)
  await assert.rejects(rpc(db, BEN, 'alive_edit', { p_id: m.id, p_body: 'hacked' }), /only edit your own/)
  await rpc(db, ADA, 'alive_edit', { p_id: m.id, p_body: 'Better' })
  await rpc(db, ADA, 'alive_delete', { p_id: m.id })
  const n = (await rpc(db, null, 'alive_since', { p_topic: 'chess', p_since: '2020-01-01' })).nodes[0]
  assert.deepEqual([n.deleted, n.body], [true, ''])
  assert.equal((await rpc(db, null, 'alive_topic', { p_key: 'chess' })).topic.count, 0)
})
test('pages do not skip or repeat', async () => {
  await as(db, ADA, `select alive_start_topic('{"key":"pages","title":"Pages"}')`)
  await db.exec(`insert into alive_nodes (id, topic_key, author, body, created_at) select gen_random_uuid(), 'pages', '${ADA}', 'm'||i, '2026-01-01'::timestamptz + (i/3) * interval '1 min' from generate_series(1,125) i`)
  const seen = new Set(); let b = {}, more = true
  while (more) { const r = await rpc(db, null, 'alive_talk', { p_topic: 'pages', ...b }); r.nodes.forEach((n) => { assert.ok(!seen.has(n.id)); seen.add(n.id) }); more = r.more; if (more) b = { p_before: r.nodes[0].at, p_before_id: r.nodes[0].id } }
  assert.equal(seen.size, 125)
})
test('ideas connect inside and across topics', async () => {
  const q = await say(ADA, 'Should people live on Mars?', { kind: 'question' })
  const a = await say(BEN, 'Not before robots build shelter', { kind: 'idea', parent: q.id, relation: 'answers' })
  const far = await rpc(db, BEN, 'alive_post', { p: { id: id(), topic: 'robotics', kind: 'idea', body: 'Robots should build first' } })
  await rpc(db, ADA, 'alive_link', { p: { id: id(), from: a.id, to: far.id, relation: 'supports' } })
  const one = await rpc(db, null, 'alive_idea', { p_id: a.id })
  assert.equal(one.nodes.length, 3); assert.equal(one.links[0].relation, 'supports')
  assert.ok((await rpc(db, null, 'alive_ideas', { p_topic: 'mars' })).nodes.length >= 2)
  assert.equal((await rpc(db, ADA, 'alive_me')).replies[0].id, a.id)
  assert.equal((await rpc(db, null, 'alive_search', { p_q: 'shelter' })).nodes[0].id, a.id)
})
test('search resolves names, aliases and odd input', async () => {
  const top = async (q) => (await rpc(db, null, 'alive_search', { p_q: q })).topics[0]?.key
  assert.equal(await top('soccer'), 'football'); assert.equal(await top('Artifical inteligence'), 'artificial-intelligence')
  assert.equal(await top('physics'), 'physics'); await top("%_\\ ' & | ! :*"); await top('東京'); assert.equal(await top(''), undefined)
})
test('starting a topic twice is one topic; duplicates by direction are refused', async () => {
  const t = { key: '海', title: '海', description: 'x' }
  await rpc(db, ADA, 'alive_start_topic', { p: t }); const r = await rpc(db, BEN, 'alive_start_topic', { p: { ...t, title: 'Sea' } })
  assert.equal(r.title, '海'); await assert.rejects(rpc(db, ADA, 'alive_start_topic', { p: { key: 'Bad Key', title: 'x' } }), /check/)
  await rpc(db, ADA, 'alive_connect', { p_source: '海', p_target: 'oceans' }); await rpc(db, BEN, 'alive_connect', { p_source: 'oceans', p_target: '海' })
  assert.equal((await rpc(db, null, 'alive_topic', { p_key: '海' })).edges.length, 1)
})
test('follow, unread, save, block, report', async () => {
  await rpc(db, CY, 'alive_follow', { p_key: 'birds', p_on: true })
  const m = await rpc(db, BEN, 'alive_post', { p: { id: id(), topic: 'birds', body: 'Heron!' } })
  let me = await rpc(db, CY, 'alive_me'); assert.equal(me.follows[0].unread, 1)
  await rpc(db, CY, 'alive_read', { p_key: 'birds', p_at: new Date(Date.now() + 1e6).toISOString() })
  await rpc(db, CY, 'alive_save', { p_id: m.id, p_on: true })
  me = await rpc(db, CY, 'alive_me'); assert.equal(me.follows[0].unread, 0); assert.equal(me.saves.length, 1)
  await rpc(db, CY, 'alive_block', { p_user: BEN, p_on: true })
  assert.equal((await rpc(db, CY, 'alive_talk', { p_topic: 'birds' })).nodes.length, 0)
  assert.equal((await rpc(db, ADA, 'alive_talk', { p_topic: 'birds' })).nodes.length, 1)
  await rpc(db, CY, 'alive_report', { p_node: m.id, p_topic: null, p_reason: 'spam' }); await rpc(db, CY, 'alive_report', { p_node: m.id, p_topic: null, p_reason: 'spam' })
  assert.equal((await as(db, CY, 'select * from alive_reports')).length, 1); assert.equal((await as(db, BEN, 'select * from alive_reports')).length, 0)
  await rpc(db, CY, 'alive_follow', { p_key: 'birds', p_on: false }); assert.equal((await rpc(db, null, 'alive_topic', { p_key: 'birds' })).topic.followers, 0)
})
test('hidden messages vanish, banned people cannot post, floods stop', async () => {
  const m = await rpc(db, BEN, 'alive_post', { p: { id: id(), topic: 'coffee', body: 'bad' } })
  await db.query('update alive_nodes set hidden_at = now() where id = $1', [m.id])
  assert.equal((await rpc(db, null, 'alive_talk', { p_topic: 'coffee' })).nodes.length, 0)
  await db.exec(`insert into alive_bans (user_id) values ('${CY}')`)
  await assert.rejects(say(CY, 'x'), /can no longer post/)
  await db.exec(`update alive_nodes set created_at = '2026-01-01' where author='${ADA}'`)
  for (let i = 0; i < 20; i++) await say(ADA, 'n' + i)
  await assert.rejects(say(ADA, 'one more'), (e) => e.code === 'P0429')
})
test('profile, works and erase', async () => {
  await rpc(db, BEN, 'alive_save_profile', { p_name: 'Benj', p_handle: 'Benj', p_bio: 'hi' })
  await assert.rejects(rpc(db, BEN, 'alive_save_profile', { p_name: 'x', p_handle: 'ada', p_bio: '' }), /taken/)
  await db.exec(`insert into posts (id,user_id,title,tags) values ('${CY}','${BEN}','Blue hour','{Photography}'); insert into post_items (post_id,kind,path) values ('${CY}','image','a.jpg')`)
  assert.equal((await rpc(db, null, 'alive_topic', { p_key: 'photography' })).works[0].path, 'a.jpg')
  assert.equal((await rpc(db, null, 'alive_person', { p_handle: 'benj' })).works.length, 1)
  await rpc(db, BEN, 'alive_erase_me'); assert.equal((await rpc(db, null, 'alive_person', { p_handle: 'benj' })).nodes.length, 0)
})
