import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const migration = await readFile(new URL('../supabase/migrations/20261118_community_stage_a.sql', import.meta.url), 'utf8')

async function database() {
  const db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key default gen_random_uuid(), created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $fn$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
    $fn$;
    grant usage on schema public,auth to anon,authenticated,service_role;
    grant execute on function auth.uid() to anon,authenticated,service_role;
  `)
  await db.exec(await readFile(new URL('../supabase/migrations/20261110_base_schema.sql', import.meta.url), 'utf8'))
  await db.exec(migration)
  return db
}

test('community migration is repeatable, starts off, locks every table and private helper, and seeds reviewed phrases', async () => {
  const db = await database()
  try {
    await db.exec(migration)
    assert.equal((await db.query('select community_enabled from public.community_settings')).rows[0].community_enabled, false)
    assert.equal((await db.query('select count(*)::int n from public.community_presets')).rows[0].n, 20)
    assert.equal((await db.query("select count(*)::int n from public.community_blocklist where not active and pattern like 'TODO_%'")).rows[0].n, 4)
    const tables = (await db.query(`select c.relname,c.relrowsecurity,
      has_table_privilege('authenticated',c.oid,'select,insert,update,delete') client_access,
      has_table_privilege('anon',c.oid,'select,insert,update,delete') anonymous_access
      from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relkind='r' and (c.relname like 'community_%' or c.relname in ('moderators','moderation_log'))`)).rows
    assert.equal(tables.length,11)
    for (const table of tables) {
      assert.equal(table.relrowsecurity,true,table.relname)
      assert.equal(table.client_access,false,table.relname)
      assert.equal(table.anonymous_access,false,table.relname)
    }
    const functions = (await db.query(`select p.proname,p.prosecdef,p.proconfig,
      has_function_privilege('anon',p.oid,'execute') anonymous_access,
      has_function_privilege('authenticated',p.oid,'execute') client_access
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and (p.proname like 'community_%' or p.proname in
      ('screen_community_text','get_community_status','accept_community_guidelines','get_community_presets','submit_hard_day',
      'send_encouragement','get_next_message_to_support','get_random_encouragement','get_my_messages','report_message',
      'hide_message_for_me','delete_my_message','leave_community','is_moderator','list_moderation_queue','review_message','ban_author_of_message','set_community_enabled'))`)).rows
    const foreignKeys = (await db.query(`select c.conname,c.confdeltype from pg_constraint c
      join pg_class t on t.oid=c.conrelid where c.contype='f' and c.confrelid='auth.users'::regclass
      and (t.relname like 'community_%' or t.relname in ('moderators','moderation_log'))`)).rows
    assert.equal(foreignKeys.length,8)
    assert.ok(foreignKeys.every(key => key.confdeltype==='c'),'all account links cascade')
    assert.equal(functions.length,25)
    for (const fn of functions) {
      assert.equal(fn.prosecdef,true,fn.proname)
      assert.ok(fn.proconfig.includes('search_path=""'),fn.proname)
      assert.equal(fn.anonymous_access,false,fn.proname)
      assert.equal(fn.client_access,!fn.proname.startsWith('community_'),fn.proname)
    }
  } finally { await db.close() }
})

test('real PostgreSQL community privacy, moderation, screening, deletion and rate-limit contract', async () => {
  const db = await database()
  try {
    await db.exec(await readFile(new URL('../supabase/tests/community_privacy.sql', import.meta.url),'utf8'))
    assert.equal((await db.query('select count(*)::int n from auth.users')).rows[0].n,0,'all synthetic accounts roll back')
    assert.equal((await db.query('select community_enabled from public.community_settings')).rows[0].community_enabled,false)
  } finally { await db.close() }
})

test('member API excludes only the just-viewed message without recording views and reports joined state accurately', async () => {
  const db = await database()
  try {
    const api = await readFile(new URL('../supabase/migrations/20261119_community_member_api.sql', import.meta.url), 'utf8')
    await db.exec(api)
    await db.exec(api)
    await db.exec(await readFile(new URL('../supabase/tests/community_member_api.sql', import.meta.url), 'utf8'))
    assert.equal((await db.query('select count(*)::int n from auth.users')).rows[0].n,0)
    assert.equal((await db.query('select community_enabled from public.community_settings')).rows[0].community_enabled,false)
    const functions = (await db.query(`select p.prosecdef,p.proconfig,
      has_function_privilege('anon',p.oid,'execute') anonymous_access from pg_proc p
      join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
      and p.proname in ('get_next_message_to_support_except','get_random_encouragement_except')`)).rows
    assert.equal(functions.length,2)
    assert.ok(functions.every(fn => fn.prosecdef && fn.proconfig.includes('search_path=""') && !fn.anonymous_access))
  } finally { await db.close() }
})


test('moderation migration is repeatable; full queue stats, access revocation, review and retention run in PostgreSQL', async () => {
  const db = await database()
  try {
    await db.exec(await readFile(new URL('../supabase/migrations/20261119_community_member_api.sql', import.meta.url), 'utf8'))
    const sql = await readFile(new URL('../supabase/migrations/20261120_community_moderation.sql', import.meta.url), 'utf8')
    await db.exec(sql); await db.exec(sql)
    await db.exec(await readFile(new URL('../supabase/tests/community_moderation.sql', import.meta.url), 'utf8'))
    assert.equal((await db.query('select count(*)::int n from auth.users')).rows[0].n, 0)
    assert.equal((await db.query('select community_enabled from public.community_settings')).rows[0].community_enabled, false)
    const functions = (await db.query(`select p.proname,p.prosecdef,p.proconfig,
      has_function_privilege('anon',p.oid,'execute') anon_access,
      has_function_privilege('authenticated',p.oid,'execute') member_access
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
      and p.proname in ('get_moderation_context','community_retention_cleanup')`)).rows
    assert.equal(functions.length, 2)
    for (const fn of functions) {
      assert.ok(fn.prosecdef && fn.proconfig.includes('search_path=""'))
      assert.equal(fn.anon_access, false)
      assert.equal(fn.member_access, fn.proname === 'get_moderation_context')
    }
  } finally { await db.close() }
})
