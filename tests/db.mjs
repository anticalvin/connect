// A throwaway Postgres shaped like the live project, with the real Alive migrations applied.
import { PGlite } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { readFileSync } from 'node:fs'
const base = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema extensions; grant usage on schema public, auth, extensions to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table public.profiles (id uuid primary key, username text not null unique check (username ~ '^[a-z0-9_.]{2,30}$'), display_name text, bio text, avatar_url text, settings jsonb not null default '{}', created_at timestamptz not null default now(), verified boolean not null default false);
alter table public.profiles enable row level security;
create policy r on public.profiles for select using (true);
create policy i on public.profiles for insert to authenticated with check (id = auth.uid());
create policy u on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create table public.posts (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade, title text, caption text, credits text, tags text[] not null default '{}', ar real not null default 0.8, created_at timestamptz not null default now());
create table public.post_items (id uuid primary key default gen_random_uuid(), post_id uuid not null references public.posts(id) on delete cascade, position integer not null default 0, kind text not null, path text, code text, body text, ar real);
alter table public.posts enable row level security; alter table public.post_items enable row level security;
create policy r on public.posts for select using (true); create policy r on public.post_items for select using (true);
grant all on public.profiles, public.posts, public.post_items to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated; -- Supabase's default
create publication supabase_realtime;`
export const ADA = '00000000-0000-4000-8000-00000000000a', BEN = '00000000-0000-4000-8000-00000000000b', CY = '00000000-0000-4000-8000-00000000000c'
export async function makeDb({ seed = true } = {}) {
  const db = await PGlite.create({ extensions: { pg_trgm } })
  await db.exec(base)
  const m = (f) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
  await db.exec(m('0007_alive.sql'))
  if (seed) await db.exec(m('0008_alive_starter_topics.sql'))
  await db.exec(`insert into public.profiles (id, username, display_name, settings) values ('${ADA}','ada','Ada','{"onboarded":true}'),('${BEN}','ben','Ben','{"onboarded":true}'),('${CY}','cy_1234','','{}')`)
  return db
}
/** Run as a signed-in person, or as a visitor when uid is null. */
export const as = (db, uid, sql, args = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? ''])
  await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`)
  return (await tx.query(sql, args)).rows
})
export const rpc = async (db, uid, fn, args = {}) => {
  if (!/^alive_[a-z_]+$/.test(fn)) throw Object.assign(new Error('unknown function'), { code: '42883' })
  const names = Object.keys(args)
  const rows = await as(db, uid, `select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`, names.map((n) => args[n]))
  return rows[0]?.r ?? null
}
