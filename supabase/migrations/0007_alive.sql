-- Alive: topic-first conversation, on the shared Frenzy (vzn) project.
-- Additive only. Every object is prefixed alive_ and nothing existing is altered.
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

/* ---------- tables ---------- */
-- The key is the address of a subject. It is derived from the title the same way on every
-- device, so two people who start the same topic offline arrive at the same place.
create table public.alive_topics (
  key text primary key check (char_length(key) between 1 and 80 and key = lower(key) and key !~ '[[:space:]/?#%&"''<>\\]'),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 280),
  field text not null default 'other' check (field in ('science','technology','mind','society','arts','nature','health','making','places','play','other')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_at timestamptz,
  node_count integer not null default 0,
  follower_count integer not null default 0,
  hidden_at timestamptz
);
create index alive_topics_last_idx on public.alive_topics (last_at desc nulls last);
create index alive_topics_created_by_idx on public.alive_topics (created_by);
create index alive_topics_title_trgm on public.alive_topics using gin (title extensions.gin_trgm_ops);

-- One alias may point at several topics: "mercury" is a planet, a metal and a god.
create table public.alive_aliases (
  alias text not null check (char_length(alias) between 1 and 80 and alias = lower(alias)),
  topic_key text not null references public.alive_topics(key) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  primary key (alias, topic_key)
);
create index alive_aliases_topic_idx on public.alive_aliases (topic_key);
create index alive_aliases_created_by_idx on public.alive_aliases (created_by);

create table public.alive_edges (
  source text not null references public.alive_topics(key) on delete cascade,
  target text not null references public.alive_topics(key) on delete cascade,
  relation text not null default 'related' check (relation in ('related','part_of')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (source, target),
  check (source <> target)
);
create unique index alive_edges_pair_idx on public.alive_edges (least(source, target), greatest(source, target));
create index alive_edges_target_idx on public.alive_edges (target);
create index alive_edges_created_by_idx on public.alive_edges (created_by);

create table public.alive_nodes (
  id uuid primary key,
  topic_key text not null references public.alive_topics(key) on delete cascade,
  author uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null default 'say' check (kind in ('say','question','idea','source')),
  body text not null check (char_length(body) <= 4000),
  url text check (char_length(url) <= 2000 and url ~* '^https?://'),
  parent_id uuid references public.alive_nodes(id) on delete set null,
  relation text check (relation in ('reply','answers','supports','challenges','builds_on')),
  post_id uuid references public.posts(id) on delete set null,
  written_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  hidden_at timestamptz,
  check (deleted_at is not null or char_length(btrim(body)) > 0),
  check (parent_id is null or parent_id <> id)
);
create index alive_nodes_talk_idx on public.alive_nodes (topic_key, created_at desc, id desc);
create index alive_nodes_delta_idx on public.alive_nodes (topic_key, updated_at);
create index alive_nodes_recent_idx on public.alive_nodes (created_at desc);
create index alive_nodes_parent_idx on public.alive_nodes (parent_id);
create index alive_nodes_author_idx on public.alive_nodes (author, created_at desc);
create index alive_nodes_post_idx on public.alive_nodes (post_id);
create index alive_nodes_fts_idx on public.alive_nodes using gin (to_tsvector('simple', body));

-- A link joins two thoughts, in one topic or across two.
create table public.alive_links (
  id uuid primary key,
  from_node uuid not null references public.alive_nodes(id) on delete cascade,
  to_node uuid not null references public.alive_nodes(id) on delete cascade,
  relation text not null default 'relates' check (relation in ('relates','supports','challenges','builds_on')),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (from_node <> to_node)
);
create unique index alive_links_pair_idx on public.alive_links (least(from_node, to_node), greatest(from_node, to_node));
create index alive_links_from_idx on public.alive_links (from_node);
create index alive_links_to_idx on public.alive_links (to_node);
create index alive_links_created_by_idx on public.alive_links (created_by);

create table public.alive_follows (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  topic_key text not null references public.alive_topics(key) on delete cascade,
  created_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (user_id, topic_key)
);
create index alive_follows_topic_idx on public.alive_follows (topic_key);

create table public.alive_saves (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  node_id uuid not null references public.alive_nodes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, node_id)
);
create index alive_saves_node_idx on public.alive_saves (node_id);

create table public.alive_reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  node_id uuid references public.alive_nodes(id) on delete cascade,
  topic_key text references public.alive_topics(key) on delete cascade,
  reason text not null check (reason in ('spam','abuse','danger','false','other')),
  note text check (char_length(note) <= 1000),
  status text not null default 'open' check (status in ('open','actioned','dismissed')),
  created_at timestamptz not null default now(),
  check (node_id is not null or topic_key is not null)
);
create unique index alive_reports_once_idx on public.alive_reports (reporter, node_id) where node_id is not null;
create index alive_reports_node_idx on public.alive_reports (node_id);
create index alive_reports_topic_idx on public.alive_reports (topic_key);

create table public.alive_blocks (
  blocker uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  blocked uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index alive_blocks_blocked_idx on public.alive_blocks (blocked);

-- Owner only (Table Editor). A row here stops someone writing in Alive.
create table public.alive_bans (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  reason text,
  created_at timestamptz not null default now()
);

/* ---------- row level security: narrow grants first, then policies ---------- */
alter table public.alive_topics enable row level security;
alter table public.alive_aliases enable row level security;
alter table public.alive_edges enable row level security;
alter table public.alive_nodes enable row level security;
alter table public.alive_links enable row level security;
alter table public.alive_follows enable row level security;
alter table public.alive_saves enable row level security;
alter table public.alive_reports enable row level security;
alter table public.alive_blocks enable row level security;
alter table public.alive_bans enable row level security;

revoke all on public.alive_topics, public.alive_aliases, public.alive_edges, public.alive_nodes, public.alive_links,
  public.alive_follows, public.alive_saves, public.alive_reports, public.alive_blocks, public.alive_bans from anon, authenticated;

grant select on public.alive_topics, public.alive_aliases, public.alive_edges, public.alive_nodes, public.alive_links to anon, authenticated;
grant insert (key, title, description, field) on public.alive_topics to authenticated;
grant update (description, field) on public.alive_topics to authenticated;
grant insert (alias, topic_key) on public.alive_aliases to authenticated;
grant insert (source, target, relation) on public.alive_edges to authenticated;
grant delete on public.alive_edges, public.alive_links to authenticated;
grant insert (id, topic_key, kind, body, url, parent_id, relation, post_id, written_at) on public.alive_nodes to authenticated;
grant update (body, url, deleted_at) on public.alive_nodes to authenticated;
grant insert (id, from_node, to_node, relation) on public.alive_links to authenticated;
grant select, delete on public.alive_follows, public.alive_saves, public.alive_blocks to authenticated;
grant insert (topic_key, last_read_at) on public.alive_follows to authenticated;
grant update (last_read_at) on public.alive_follows to authenticated;
grant insert (node_id) on public.alive_saves to authenticated;
grant insert (blocked) on public.alive_blocks to authenticated;
grant select on public.alive_reports to authenticated;
grant insert (node_id, topic_key, reason, note) on public.alive_reports to authenticated;

create policy "topics readable" on public.alive_topics for select using (hidden_at is null);
create policy "topics start" on public.alive_topics for insert to authenticated with check (created_by = (select auth.uid()));
create policy "topics describe own" on public.alive_topics for update to authenticated using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
create policy "aliases readable" on public.alive_aliases for select using (true);
create policy "aliases add" on public.alive_aliases for insert to authenticated with check (created_by = (select auth.uid()));
create policy "edges readable" on public.alive_edges for select using (true);
create policy "edges add" on public.alive_edges for insert to authenticated with check (created_by = (select auth.uid()));
create policy "edges remove own" on public.alive_edges for delete to authenticated using (created_by = (select auth.uid()));
create policy "nodes readable" on public.alive_nodes for select using (hidden_at is null);
create policy "nodes write own" on public.alive_nodes for insert to authenticated with check (author = (select auth.uid()));
create policy "nodes change own" on public.alive_nodes for update to authenticated using (author = (select auth.uid()) and deleted_at is null) with check (author = (select auth.uid()));
create policy "links readable" on public.alive_links for select using (true);
create policy "links add own" on public.alive_links for insert to authenticated with check (created_by = (select auth.uid()));
create policy "links remove own" on public.alive_links for delete to authenticated using (created_by = (select auth.uid()));
create policy "follows own" on public.alive_follows for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "saves own" on public.alive_saves for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "blocks own" on public.alive_blocks for all to authenticated using (blocker = (select auth.uid())) with check (blocker = (select auth.uid()));
create policy "reports read own" on public.alive_reports for select to authenticated using (reporter = (select auth.uid()));
create policy "reports send" on public.alive_reports for insert to authenticated with check (reporter = (select auth.uid()));
create policy "bans closed" on public.alive_bans for select to authenticated using (false);

/* ---------- triggers: authorship, bans, rate limits, server-derived counts ---------- */
create function public.alive_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n integer; cap integer; span interval;
begin
  if me is null then return new; end if; -- owner / service role
  if exists (select 1 from public.alive_bans where user_id = me) then
    raise exception 'This account can read Alive but can no longer post.' using errcode = 'P0001';
  end if;
  if tg_table_name = 'alive_nodes' then
    -- offline messages keep the time they were written, within reason
    new.written_at := least(greatest(new.written_at, now() - interval '30 days'), now());
    cap := 20; span := interval '1 minute';
    select count(*) into n from public.alive_nodes where author = me and created_at > now() - span;
  elsif tg_table_name = 'alive_topics' then
    new.created_by := me; cap := 20; span := interval '1 day';
    select count(*) into n from public.alive_topics where created_by = me and created_at > now() - span;
  elsif tg_table_name = 'alive_edges' then
    new.created_by := me; cap := 60; span := interval '1 hour';
    select count(*) into n from public.alive_edges where created_by = me and created_at > now() - span;
  elsif tg_table_name = 'alive_links' then
    cap := 60; span := interval '1 hour';
    select count(*) into n from public.alive_links where created_by = me and created_at > now() - span;
  elsif tg_table_name = 'alive_aliases' then
    new.created_by := me; cap := 200; span := interval '100 years';
    select count(*) into n from public.alive_aliases where created_by = me;
  elsif tg_table_name = 'alive_reports' then
    cap := 30; span := interval '1 day';
    select count(*) into n from public.alive_reports where reporter = me and created_at > now() - span;
  end if;
  if n >= cap then
    raise exception 'You are going a little fast. Wait a moment and try again.' using errcode = 'P0429';
  end if;
  return new;
end $$;
create trigger alive_nodes_guard before insert on public.alive_nodes for each row execute function public.alive_guard();
create trigger alive_topics_guard before insert on public.alive_topics for each row execute function public.alive_guard();
create trigger alive_edges_guard before insert on public.alive_edges for each row execute function public.alive_guard();
create trigger alive_links_guard before insert on public.alive_links for each row execute function public.alive_guard();
create trigger alive_aliases_guard before insert on public.alive_aliases for each row execute function public.alive_guard();
create trigger alive_reports_guard before insert on public.alive_reports for each row execute function public.alive_guard();

create function public.alive_node_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  if new.deleted_at is not null and old.deleted_at is null then
    new.deleted_at := now(); new.body := ''; new.url := null; new.post_id := null; -- deleting really removes the words
  elsif new.body is distinct from old.body or new.url is distinct from old.url then
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger alive_nodes_changed before update on public.alive_nodes for each row execute function public.alive_node_changed();

create function public.alive_count_node() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.alive_topics set node_count = node_count + 1, last_at = new.created_at where key = new.topic_key;
  elsif (new.deleted_at is not null and old.deleted_at is null) or (new.hidden_at is not null and old.hidden_at is null and new.deleted_at is null) then
    update public.alive_topics set node_count = greatest(0, node_count - 1) where key = new.topic_key;
  elsif old.hidden_at is not null and new.hidden_at is null and new.deleted_at is null then
    update public.alive_topics set node_count = node_count + 1 where key = new.topic_key;
  end if;
  return null;
end $$;
create trigger alive_nodes_count after insert or update of deleted_at, hidden_at on public.alive_nodes for each row execute function public.alive_count_node();

create function public.alive_count_follow() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then update public.alive_topics set follower_count = follower_count + 1 where key = new.topic_key;
  else update public.alive_topics set follower_count = greatest(0, follower_count - 1) where key = old.topic_key; end if;
  return null;
end $$;
create trigger alive_follows_count after insert or delete on public.alive_follows for each row execute function public.alive_count_follow();

revoke execute on function public.alive_guard(), public.alive_node_changed(), public.alive_count_node(), public.alive_count_follow() from public, anon, authenticated;

/* ---------- reading: all security invoker, so the policies above still decide ---------- */
create function public.alive_node_json(n public.alive_nodes) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', n.id, 'topic', n.topic_key, 'kind', n.kind, 'body', n.body, 'url', n.url,
    'parent', n.parent_id, 'relation', n.relation, 'post', n.post_id, 'at', n.created_at, 'written', n.written_at,
    'updated', n.updated_at, 'edited', n.edited_at is not null, 'deleted', n.deleted_at is not null,
    'author', (select jsonb_build_object('id', p.id, 'handle', p.username, 'name', coalesce(nullif(p.display_name, ''), p.username), 'avatar', p.avatar_url, 'verified', p.verified) from public.profiles p where p.id = n.author))
$$;

create function public.alive_topic_json(t public.alive_topics) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('key', t.key, 'title', t.title, 'description', t.description, 'field', t.field,
    'count', t.node_count, 'followers', t.follower_count, 'last', t.last_at, 'created', t.created_at, 'by', t.created_by)
$$;

create function public.alive_blocked(a uuid) returns boolean language sql stable set search_path = '' as $$
  select (select auth.uid()) is not null and exists (select 1 from public.alive_blocks b where b.blocker = (select auth.uid()) and b.blocked = a)
$$;
-- visitors have no access to blocks at all, so they get their own always-false path
create function public.alive_visible(a uuid) returns boolean language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then return true; end if;
  return not public.alive_blocked(a);
end $$;

-- A Frenzy post, small enough to sit inside a conversation.
create function public.alive_work_json(po public.posts) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', po.id, 'title', po.title, 'caption', po.caption, 'ar', po.ar, 'handle', p.username, 'name', coalesce(nullif(p.display_name, ''), p.username),
    'kind', i.kind, 'path', i.path, 'body', i.body)
  from public.profiles p left join lateral (select * from public.post_items where post_id = po.id order by position limit 1) i on true where p.id = po.user_id
$$;
create function public.alive_works(p_ids uuid[]) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(public.alive_work_json(po)), '[]') from public.posts po where po.id = any (p_ids[1:50])
$$;

create function public.alive_atlas() returns jsonb language sql stable set search_path = '' as $$
  with t as (select * from public.alive_topics order by last_at desc nulls last, created_at limit 800)
  select jsonb_build_object(
    'topics', coalesce((select jsonb_agg(public.alive_topic_json(t)) from t), '[]'),
    'edges', coalesce((select jsonb_agg(jsonb_build_array(e.source, e.target, e.relation)) from public.alive_edges e where e.source in (select key from t) and e.target in (select key from t)), '[]'),
    'aliases', coalesce((select jsonb_agg(jsonb_build_array(a.alias, a.topic_key)) from public.alive_aliases a where a.topic_key in (select key from t)), '[]'))
$$;

create function public.alive_topic(p_key text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'topic', public.alive_topic_json(t),
    'edges', coalesce((select jsonb_agg(jsonb_build_array(e.source, e.target, e.relation, e.created_by)) from public.alive_edges e where p_key in (e.source, e.target)), '[]'),
    'near', coalesce((select jsonb_agg(public.alive_topic_json(x)) from public.alive_topics x where x.key in
       (select case when e.source = p_key then e.target else e.source end from public.alive_edges e where p_key in (e.source, e.target))), '[]'),
    'aliases', coalesce((select jsonb_agg(a.alias order by a.alias) from public.alive_aliases a where a.topic_key = p_key), '[]'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'handle', p.username, 'name', coalesce(nullif(p.display_name, ''), p.username), 'avatar', p.avatar_url, 'verified', p.verified, 'last', x.last) order by x.last desc)
       from (select n.author, max(n.created_at) as last from public.alive_nodes n where n.topic_key = p_key and n.deleted_at is null group by n.author order by 2 desc limit 30) x join public.profiles p on p.id = x.author where public.alive_visible(p.id)), '[]'),
    'works', coalesce((select jsonb_agg(w.j) from (select public.alive_work_json(po) as j from public.posts po
       where exists (select 1 from unnest(po.tags) g where lower(g) = lower(t.title) or lower(g) = p_key or lower(g) in (select alias from public.alive_aliases where topic_key = p_key))
       order by po.created_at desc limit 12) w), '[]'))
  from public.alive_topics t where t.key = p_key
$$;

create function public.alive_talk(p_topic text, p_before timestamptz default null, p_before_id uuid default null, p_limit integer default 50) returns jsonb language sql stable set search_path = '' as $$
  with page as (
    select n.* from public.alive_nodes n where n.topic_key = p_topic and public.alive_visible(n.author)
      and (p_before is null or (n.created_at, n.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by n.created_at desc, n.id desc limit least(greatest(p_limit, 1), 100))
  select jsonb_build_object(
    'nodes', coalesce((select jsonb_agg(public.alive_node_json(page::public.alive_nodes) order by page.created_at, page.id) from page), '[]'),
    'parents', coalesce((select jsonb_agg(public.alive_node_json(q)) from public.alive_nodes q where q.id in (select parent_id from page) and q.id not in (select id from page) and public.alive_visible(q.author)), '[]'),
    'more', (select count(*) from page) = least(greatest(p_limit, 1), 100),
    'now', now())
$$;

-- Everything that changed since a moment: how a phone catches up after losing signal.
create function public.alive_since(p_topic text, p_since timestamptz) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('now', now(), 'nodes', coalesce((select jsonb_agg(public.alive_node_json(n) order by n.created_at, n.id) from
    (select * from public.alive_nodes where topic_key = p_topic and updated_at > p_since and public.alive_visible(author) order by updated_at limit 300) x join public.alive_nodes n on n.id = x.id), '[]'))
$$;

create function public.alive_ideas(p_topic text) returns jsonb language sql stable set search_path = '' as $$
  with r as (select n.* from public.alive_nodes n where n.topic_key = p_topic and public.alive_visible(n.author) and n.deleted_at is null
      and (n.kind <> 'say' or n.relation in ('answers','supports','challenges','builds_on')) order by n.created_at desc limit 400)
  select jsonb_build_object('nodes', coalesce((select jsonb_agg(public.alive_node_json(r::public.alive_nodes)) from r), '[]'),
    'links', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'from', l.from_node, 'to', l.to_node, 'relation', l.relation, 'by', l.created_by))
      from public.alive_links l where l.from_node in (select id from r) or l.to_node in (select id from r)), '[]'))
$$;

create function public.alive_idea(p_id uuid) returns jsonb language sql stable set search_path = '' as $$
  with recursive up as (
    select n.id, n.parent_id, 0 as d from public.alive_nodes n where n.id = p_id
    union all select n.id, n.parent_id, up.d + 1 from public.alive_nodes n join up on n.id = up.parent_id where up.d < 12),
  l as (select * from public.alive_links where p_id in (from_node, to_node) order by created_at desc limit 100),
  ids as (select id from up union select id from public.alive_nodes where parent_id = p_id
    union select from_node from l union select to_node from l)
  select jsonb_build_object(
    'nodes', coalesce((select jsonb_agg(public.alive_node_json(n)) from public.alive_nodes n where n.id in (select id from ids) and public.alive_visible(n.author)), '[]'),
    'links', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'from', l.from_node, 'to', l.to_node, 'relation', l.relation, 'by', l.created_by)) from l), '[]'))
$$;

create function public.alive_search(p_q text) returns jsonb language sql stable set search_path = '' as $$
  with q as (select btrim(left(p_q, 80)) as raw, replace(replace(replace(btrim(left(p_q, 80)), '\', '\\'), '%', '\%'), '_', '\_') as pat),
  words as (select string_agg(w || ':*', ' & ') as ts from q, regexp_split_to_table(regexp_replace(q.raw, '[^[:alnum:][:space:]]', ' ', 'g'), '\s+') w where w <> ''),
  t as (
    select x.key, max(x.s) as s from (
      select t.key, case when lower(t.title) = lower(q.raw) then 3 when t.title ilike q.pat || '%' then 2 else 1 + extensions.similarity(t.title, q.raw) end as s
        from public.alive_topics t, q where t.title ilike '%' || q.pat || '%' or extensions.similarity(t.title, q.raw) > 0.35
      union all select a.topic_key, case when a.alias = lower(q.raw) then 2.9 else 1.5 end from public.alive_aliases a, q where a.alias like lower(q.pat) || '%'
      union all select t.key, 0.5 from public.alive_topics t, q where char_length(q.raw) > 3 and t.description ilike '%' || q.pat || '%'
    ) x group by x.key order by 2 desc limit 20)
  select case when (select raw from q) = '' then jsonb_build_object('topics', '[]'::jsonb, 'nodes', '[]'::jsonb, 'people', '[]'::jsonb) else jsonb_build_object(
    'topics', coalesce((select jsonb_agg(public.alive_topic_json(o) order by t.s desc, o.node_count desc) from t join public.alive_topics o on o.key = t.key), '[]'),
    'nodes', coalesce((select jsonb_agg(public.alive_node_json(n)) from (select n.* from public.alive_nodes n, words
        where words.ts is not null and to_tsvector('simple', n.body) @@ to_tsquery('simple', words.ts) and n.deleted_at is null and public.alive_visible(n.author)
        order by (n.kind <> 'say') desc, n.created_at desc limit 20) x join public.alive_nodes n on n.id = x.id), '[]'),
    'people', coalesce((select jsonb_agg(x.j) from (select jsonb_build_object('id', p.id, 'handle', p.username, 'name', coalesce(nullif(p.display_name, ''), p.username), 'avatar', p.avatar_url, 'verified', p.verified) as j
        from public.profiles p, q where char_length(q.raw) > 1 and (p.username ilike q.pat || '%' or p.display_name ilike '%' || q.pat || '%') limit 8) x), '[]')) end
$$;

create function public.alive_person(p_handle text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('person', jsonb_build_object('id', p.id, 'handle', p.username, 'name', coalesce(nullif(p.display_name, ''), p.username), 'avatar', p.avatar_url, 'verified', p.verified, 'bio', p.bio, 'since', p.created_at),
    'nodes', coalesce((select jsonb_agg(public.alive_node_json(n) order by n.created_at desc) from (select * from public.alive_nodes where author = p.id and deleted_at is null and hidden_at is null order by created_at desc limit 40) x join public.alive_nodes n on n.id = x.id), '[]'),
    'works', coalesce((select jsonb_agg(w.j) from (select public.alive_work_json(po) as j from public.posts po where po.user_id = p.id order by po.created_at desc limit 12) w), '[]'))
  from public.profiles p where p.username = lower(p_handle)
$$;

create function public.alive_recent() returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(public.alive_node_json(n) order by n.created_at desc), '[]') from (
    select distinct on (topic_key) * from (select * from public.alive_nodes where deleted_at is null and public.alive_visible(author) order by created_at desc limit 300) r order by topic_key, created_at desc) x
    join public.alive_nodes n on n.id = x.id
$$;

create function public.alive_me() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'profile', jsonb_build_object('id', p.id, 'handle', p.username, 'name', coalesce(p.display_name, ''), 'bio', coalesce(p.bio, ''), 'avatar', p.avatar_url, 'verified', p.verified, 'welcomed', coalesce((p.settings->>'onboarded')::boolean, false)),
    'follows', coalesce((select jsonb_agg(jsonb_build_object('key', f.topic_key, 'read', f.last_read_at,
        'unread', (select count(*) from (select 1 from public.alive_nodes n where n.topic_key = f.topic_key and n.created_at > f.last_read_at and n.author <> p.id and n.deleted_at is null limit 100) c)) order by f.created_at) from public.alive_follows f), '[]'),
    'saves', coalesce((select jsonb_agg(public.alive_node_json(n) order by s.created_at desc) from public.alive_saves s join public.alive_nodes n on n.id = s.node_id), '[]'),
    'blocks', coalesce((select jsonb_agg(jsonb_build_object('id', b.blocked, 'handle', q.username)) from public.alive_blocks b join public.profiles q on q.id = b.blocked), '[]'),
    'replies', coalesce((select jsonb_agg(public.alive_node_json(n) order by n.created_at desc) from
        (select c.* from public.alive_nodes c join public.alive_nodes m on m.id = c.parent_id where m.author = p.id and c.author <> p.id and c.deleted_at is null and public.alive_visible(c.author) order by c.created_at desc limit 40) x join public.alive_nodes n on n.id = x.id), '[]'))
  from public.profiles p where p.id = auth.uid()
$$;

/* ---------- writing: safe to repeat, because a phone may send twice ---------- */
create function public.alive_start_topic(p jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare r public.alive_topics;
begin
  insert into public.alive_topics (key, title, description, field)
    values (p->>'key', btrim(p->>'title'), coalesce(btrim(p->>'description'), ''), coalesce(p->>'field', 'other')) on conflict (key) do nothing;
  select * into r from public.alive_topics where key = p->>'key';
  if r.key is null then raise exception 'That topic is not available.'; end if;
  return public.alive_topic_json(r);
end $$;

create function public.alive_describe_topic(p_key text, p_description text, p_field text) returns void language plpgsql set search_path = '' as $$
begin
  update public.alive_topics set description = btrim(p_description), field = p_field where key = p_key;
  if not found then raise exception 'Only the person who started a topic can change its description.'; end if;
end $$;

create function public.alive_alias(p_key text, p_alias text) returns void language sql set search_path = '' as $$
  insert into public.alive_aliases (alias, topic_key) values (lower(btrim(p_alias)), p_key) on conflict do nothing
$$;

create function public.alive_connect(p_source text, p_target text, p_relation text default 'related') returns void language sql set search_path = '' as $$
  insert into public.alive_edges (source, target, relation) values (p_source, p_target, p_relation) on conflict do nothing
$$;
create function public.alive_disconnect(p_source text, p_target text) returns void language sql set search_path = '' as $$
  delete from public.alive_edges where (source = p_source and target = p_target) or (source = p_target and target = p_source)
$$;

create function public.alive_post(p jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare r public.alive_nodes; nid uuid := (p->>'id')::uuid; par uuid := (p->>'parent')::uuid; work uuid := (p->>'post')::uuid;
begin
  if auth.uid() is null then raise exception 'Sign in to post.' using errcode = '42501'; end if;
  -- already here? then this is a resend, not a new message
  select * into r from public.alive_nodes where id = nid;
  if r.id is null then
    if par is not null and not exists (select 1 from public.alive_nodes where id = par) then par := null; end if;
    if work is not null and not exists (select 1 from public.posts where id = work) then work := null; end if;
    insert into public.alive_nodes (id, topic_key, kind, body, url, parent_id, relation, post_id, written_at)
      values (nid, p->>'topic', coalesce(p->>'kind', 'say'), btrim(p->>'body'), nullif(p->>'url', ''), par, case when par is null then null else coalesce(p->>'relation', 'reply') end, work, coalesce((p->>'written')::timestamptz, now()))
      on conflict (id) do nothing;
    select * into r from public.alive_nodes where id = nid;
  end if;
  if r.id is null or r.author <> auth.uid() then raise exception 'That message id is already in use.'; end if;
  return public.alive_node_json(r);
end $$;

create function public.alive_edit(p_id uuid, p_body text) returns void language plpgsql set search_path = '' as $$
begin
  update public.alive_nodes set body = btrim(p_body) where id = p_id;
  if not found then raise exception 'You can only edit your own messages.'; end if;
end $$;
create function public.alive_delete(p_id uuid) returns void language sql set search_path = '' as $$
  update public.alive_nodes set deleted_at = now() where id = p_id and author = auth.uid()
$$;
create function public.alive_erase_me() returns void language sql set search_path = '' as $$
  update public.alive_nodes set deleted_at = now() where author = auth.uid() and deleted_at is null;
  delete from public.alive_links where created_by = auth.uid();
  delete from public.alive_follows where user_id = auth.uid();
  delete from public.alive_saves where user_id = auth.uid();
$$;

create function public.alive_link(p jsonb) returns void language sql set search_path = '' as $$
  insert into public.alive_links (id, from_node, to_node, relation) values ((p->>'id')::uuid, (p->>'from')::uuid, (p->>'to')::uuid, coalesce(p->>'relation', 'relates')) on conflict do nothing
$$;
create function public.alive_unlink(p_id uuid) returns void language sql set search_path = '' as $$
  delete from public.alive_links where id = p_id and created_by = auth.uid()
$$;

create function public.alive_follow(p_key text, p_on boolean) returns void language plpgsql set search_path = '' as $$
begin
  if p_on then insert into public.alive_follows (topic_key) values (p_key) on conflict do nothing;
  else delete from public.alive_follows where topic_key = p_key and user_id = auth.uid(); end if;
end $$;
create function public.alive_read(p_key text, p_at timestamptz) returns void language sql set search_path = '' as $$
  update public.alive_follows set last_read_at = greatest(last_read_at, least(p_at, now())) where topic_key = p_key and user_id = auth.uid()
$$;
create function public.alive_save(p_id uuid, p_on boolean) returns void language plpgsql set search_path = '' as $$
begin
  if p_on then insert into public.alive_saves (node_id) values (p_id) on conflict do nothing;
  else delete from public.alive_saves where node_id = p_id and user_id = auth.uid(); end if;
end $$;
create function public.alive_block(p_user uuid, p_on boolean) returns void language plpgsql set search_path = '' as $$
begin
  if p_on then insert into public.alive_blocks (blocked) values (p_user) on conflict do nothing;
  else delete from public.alive_blocks where blocked = p_user and blocker = auth.uid(); end if;
end $$;
create function public.alive_report(p_node uuid, p_topic text, p_reason text, p_note text default null) returns void language sql set search_path = '' as $$
  insert into public.alive_reports (node_id, topic_key, reason, note) values (p_node, p_topic, p_reason, nullif(btrim(p_note), '')) on conflict do nothing
$$;
create function public.alive_save_profile(p_name text, p_handle text, p_bio text) returns void language plpgsql set search_path = '' as $$
begin
  if lower(p_handle) !~ '^[a-z0-9_.]{2,30}$' then raise exception 'Handles use 2 to 30 letters, numbers, dots or underscores.'; end if;
  update public.profiles set display_name = left(btrim(p_name), 60), username = lower(p_handle), bio = left(btrim(p_bio), 300), settings = settings || '{"onboarded":true}' where id = auth.uid();
  if not found then insert into public.profiles (id, username, display_name, bio, settings) values (auth.uid(), lower(p_handle), left(btrim(p_name), 60), left(btrim(p_bio), 300), '{"onboarded":true}'); end if;
exception when unique_violation then raise exception 'That handle is taken. Try another.';
end $$;

/* writing needs an account */
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('alive_me','alive_start_topic','alive_describe_topic','alive_alias','alive_connect','alive_disconnect','alive_post','alive_edit','alive_delete','alive_erase_me',
     'alive_link','alive_unlink','alive_follow','alive_read','alive_save','alive_block','alive_report','alive_save_profile','alive_blocked')
  loop execute format('revoke execute on function %s from public, anon', f.sig); execute format('grant execute on function %s to authenticated', f.sig); end loop;
end $$;

alter publication supabase_realtime add table public.alive_nodes;
