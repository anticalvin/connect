// Prints one hash for Alive's functions, policies, grants and starter topics, to compare a live database with this repo.
import { makeDb } from './db.mjs'
export const SQL = `select md5(string_agg(x, '|' order by x)) as hash, count(*)::int as n from (
 select md5(p.proname || p.prosrc || p.prosecdef::text || coalesce(array_to_string(p.proconfig, ','), '')) as x from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'alive\\_%'
 union all select md5(tablename || policyname || cmd || roles::text) from pg_policies where tablename like 'alive\\_%'
 union all select md5(table_name || column_name || privilege_type || grantee) from information_schema.column_privileges where table_name like 'alive\\_%' and grantee in ('anon', 'authenticated')
 union all select md5(indexname) from pg_indexes where tablename like 'alive\\_%') s`
if (process.argv[1]?.endsWith('fingerprint.mjs')) {
  const db = await makeDb(); console.log(SQL); console.log((await db.query(SQL)).rows)
  console.log((await db.query(`select (select md5(string_agg(key || title || description || field, '|' order by key)) from alive_topics) as t, (select md5(string_agg(source || target || relation, '|' order by source, target)) from alive_edges) as e, (select md5(string_agg(alias || topic_key, '|' order by alias, topic_key)) from alive_aliases) as a`)).rows)
}
