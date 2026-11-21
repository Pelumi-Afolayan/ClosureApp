-- Community stage A. Database only; feature remains OFF on fresh installation.
-- Run the entire file after the base schema. Rerunnable and transactional.
begin;
set local lock_timeout = '5s';

create table if not exists public.community_settings (
  singleton boolean primary key default true check (singleton),
  community_enabled boolean not null default false,
  guidelines_version integer not null default 1 check (guidelines_version > 0),
  max_hard_day_per_day integer not null default 2 check (max_hard_day_per_day between 1 and 100),
  max_encouragements_per_day integer not null default 10 check (max_encouragements_per_day between 1 and 100),
  report_hide_threshold integer not null default 3 check (report_hide_threshold between 1 and 100)
);
insert into public.community_settings(singleton) values(true) on conflict do nothing;
create table if not exists public.community_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  accepted_guidelines_version integer not null check (accepted_guidelines_version > 0),
  confirmed_adult boolean not null,
  accepted_at timestamptz not null default now(),
  banned_until timestamptz,
  banned_permanently boolean not null default false
);
-- Minimal ban state survives leaving; the membership itself is deleted.
create table if not exists public.community_bans (
  user_id uuid primary key references auth.users(id) on delete cascade,
  banned_until timestamptz,
  banned_permanently boolean not null default false
);
create table if not exists public.community_presets (
  id uuid primary key default gen_random_uuid(),
  body text not null unique check (length(btrim(body)) between 1 and 140 and body = btrim(body)),
  active boolean not null default true
);
create table if not exists public.community_messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('hard_day','encouragement')),
  parent_id uuid references public.community_messages(id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 140 and body = btrim(body)),
  preset_id uuid references public.community_presets(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','hidden','urgent_review')),
  reject_reason text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  safety_hold boolean not null default false,
  check (parent_id is null or kind = 'encouragement'),
  check (kind = 'encouragement' or preset_id is null)
);
create table if not exists public.community_reports (
  message_id uuid not null references public.community_messages(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('contact_details','names_someone','abusive','reconcile_pressure','spam','other','urgent_support')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  primary key(message_id, reporter_id)
);
create table if not exists public.community_hidden_for_user (
  user_id uuid not null references auth.users(id) on delete cascade,
  message_id uuid not null references public.community_messages(id) on delete cascade,
  primary key(user_id, message_id)
);
create table if not exists public.community_blocklist (
  id uuid primary key default gen_random_uuid(),
  pattern text not null unique,
  category text not null check (category in ('contact','abuse','self_harm','spam')),
  action text not null check (action in ('reject','urgent')),
  active boolean not null default true
);
create table if not exists public.moderators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_owner boolean not null default false
);
create table if not exists public.moderation_log (
  id uuid primary key default gen_random_uuid(),
  message_id uuid references public.community_messages(id) on delete set null,
  moderator_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('approve','reject','hide','ban')),
  reason_code text not null check (reason_code in ('reviewed','contact_details','names_someone','abusive','reconcile_pressure','spam','other','urgent_support')),
  created_at timestamptz not null default now()
);
-- Operational count only. Survives leave/rejoin to prevent daily-limit evasion.
-- No text/recipient/urge data. Purging past dates is added to the stage-C schedule.
create table if not exists public.community_daily_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  kind text not null check (kind in ('hard_day','encouragement')),
  sent_count integer not null default 1 check (sent_count=1),
  created_at timestamptz not null default now()
);
create index if not exists community_usage_window on public.community_daily_usage(user_id,kind,created_at);
create index if not exists community_message_queue on public.community_messages(status, created_at);
create index if not exists community_message_author on public.community_messages(author_id, created_at);
create index if not exists community_message_parent on public.community_messages(parent_id);
create index if not exists community_report_author on public.community_reports(reporter_id);

-- No direct client policies: APIs below are the only client access path.
do $$ declare t text; begin
  foreach t in array array['community_settings','community_members','community_presets','community_messages',
    'community_reports','community_hidden_for_user','community_blocklist','moderators','moderation_log','community_daily_usage','community_bans'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
  end loop;
end $$;

insert into public.community_presets(body) values
 ('You''re not alone.'),('One day at a time.'),('Be gentle with yourself today.'),
 ('Sending you strength.'),('Rest if you need to.'),('Take it one hour at a time.'),
 ('You deserve care and kindness.'),('You don''t have to figure everything out today.'),
 ('There is room for how you feel.'),('A small pause can be enough for now.'),
 ('You can take this at your own pace.'),('Your feelings matter.'),
 ('You are more than this difficult moment.'),('It''s okay to ask for support.'),
 ('You don''t need perfect words.'),('A little rest is allowed.'),
 ('There is no deadline for healing.'),('You can begin again gently.'),
 ('You deserve a little breathing room.'),('I hope today brings you a moment of calm.')
 on conflict(body) do nothing;

-- Automatic screening is a FIRST PASS ONLY. Human review is the real safeguard.
-- Avoid promising complete multilingual, contact-detail or self-harm detection.
insert into public.community_blocklist(pattern,category,action) values
 ('kill[[:space:]]*(myself|me)|end[[:space:]]*(my[[:space:]]*)?life|end[[:space:]]*it[[:space:]]*all','self_harm','urgent'),
 ('suicid|self[[:space:]-]*harm|hurt[[:space:]]*myself|want[[:space:]]*to[[:space:]]*die','self_harm','urgent'),
 ('(you|they|she|he)[[:space:]]+(are|is)[[:space:]]+(worthless|trash)|kill[[:space:]]+(you|them|her|him)','abuse','reject'),
 ('buy[[:space:]]*now|guaranteed[[:space:]]*(profit|returns)|free[[:space:]]*crypto','spam','reject')
 on conflict(pattern) do nothing;
-- TODO OWNER: replace these DISABLED placeholders with reviewed local terms.
-- Do not enable placeholders or assume English screening covers these languages.
insert into public.community_blocklist(pattern,category,action,active) values
 ('TODO_PIDGIN_OWNER_VERIFIED_TERMS','self_harm','urgent',false),
 ('TODO_YORUBA_OWNER_VERIFIED_TERMS','self_harm','urgent',false),
 ('TODO_IGBO_OWNER_VERIFIED_TERMS','self_harm','urgent',false),
 ('TODO_HAUSA_OWNER_VERIFIED_TERMS','self_harm','urgent',false)
 on conflict(pattern) do nothing;

create or replace function public.community_require_member()
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); s public.community_settings%rowtype; m public.community_members%rowtype;
begin
  if u is null then raise exception 'community_sign_in_required' using errcode='42501'; end if;
  select * into s from public.community_settings where singleton for share;
  if not found or not s.community_enabled then raise exception 'community_paused' using errcode='42501'; end if;
  -- Serializes submissions for this member; count updates are atomic as well.
  select * into m from public.community_members where user_id=u for update;
  if not found then raise exception 'community_guidelines_required' using errcode='42501'; end if;
  if m.banned_permanently or m.banned_until > now() or exists(select 1 from public.community_bans b where b.user_id=u and (b.banned_permanently or b.banned_until>now())) then raise exception 'community_account_paused' using errcode='42501'; end if;
  if not m.confirmed_adult or m.accepted_guidelines_version <> s.guidelines_version then
    raise exception 'community_guidelines_required' using errcode='42501';
  end if;
  return u;
end $$;
create or replace function public.community_require_moderator(owner_only boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null or not exists(select 1 from public.moderators where user_id=u and (not owner_only or is_owner)) then
    raise exception 'community_moderator_required' using errcode='42501';
  end if;
  return u;
end $$;
create or replace function public.community_normalize_text(value text)
returns text language sql immutable security definer set search_path = '' as $$
 select lower(regexp_replace(translate(translate(coalesce(value,''),
   chr(8203)||chr(8204)||chr(8205)||chr(8288)||chr(65279), ''),
   '０１２３４５６７８９','0123456789'), '[[:space:]]+', ' ', 'g'));
$$;
create or replace function public.community_screen_text(value text)
returns text language plpgsql security definer set search_path = '' as $$
declare raw text; plain text; compact text;
begin
  if value is null or length(btrim(value)) not between 1 and 140 then return 'reject'; end if;
  raw := public.community_normalize_text(value);
  if length(btrim(raw))=0 then return 'reject'; end if;
  plain := translate(raw,'013457','oieast');
  compact := regexp_replace(raw,'[[:space:]]','','g');
  -- Urgent takes precedence even if contact details/abuse are also present.
  if exists(select 1 from public.community_blocklist b where b.active and b.action='urgent'
    and (raw ~ b.pattern or plain ~ b.pattern)) then return 'urgent'; end if;
  if compact ~ '(https?[:/]|hxxps?[:/]|www\.|[[:alnum:]_.+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}|[[:alnum:]-]+\.(com|org|net|ng|co|io|me|app|gov|edu|xyz)([^[:alpha:]]|$))'
    or raw ~ '(^|[^[:alnum:]])@[[:alnum:]_]+'
    or raw ~ '([0-9][^[:alpha:]0-9]*){7}'
    or raw ~ '(whats[[:space:]]*app|telegram|snapchat|instagram|tiktok|discord|signal)[[:space:][:punct:]]+[[:alnum:]_@+.-]+'
    or raw ~ '[[:alnum:]_.+-]+[[:space:]]+at[[:space:]]+[[:alnum:].-]+[[:space:]]+dot[[:space:]]+[[:alpha:]]+' then return 'reject'; end if;
  if exists(select 1 from public.community_blocklist b where b.active and b.action='reject'
    and (raw ~ b.pattern or plain ~ b.pattern)) then return 'reject'; end if;
  return 'ok';
end $$;
create or replace function public.screen_community_text(value text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform public.community_require_member();
  return public.community_screen_text(value);
end $$;
create or replace function public.community_take_daily_slot(message_kind text, u uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare zone text; day date; max_count integer; used integer;
begin
  if u is distinct from auth.uid() or message_kind is null or message_kind not in ('hard_day','encouragement') then
    raise exception 'community_not_allowed' using errcode='42501';
  end if;
  select p.timezone into zone from public.profiles p where p.id=u;
  if zone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=zone) then zone := 'UTC'; end if;
  day := (now() at time zone zone)::date;
  select case when message_kind='hard_day' then max_hard_day_per_day else max_encouragements_per_day end
    into max_count from public.community_settings where singleton;
  -- The caller already holds its membership FOR UPDATE lock. Count real sending
  -- times so changing the profile timezone does not reset a calendar-date counter.
  select count(*) into used from public.community_daily_usage d where d.user_id=u and d.kind=message_kind
    and d.created_at >= (day::timestamp at time zone zone)
    and d.created_at < ((day+1)::timestamp at time zone zone);
  if used>=max_count then return false; end if;
  insert into public.community_daily_usage(user_id,usage_date,kind) values(u,day,message_kind);
  return true;
end $$;

create or replace function public.get_community_status()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); s public.community_settings%rowtype; m public.community_members%rowtype;
begin
  if u is null then raise exception 'community_sign_in_required' using errcode='42501'; end if;
  select * into s from public.community_settings where singleton;
  select * into m from public.community_members where user_id=u;
  return jsonb_build_object('enabled',s.community_enabled,'guidelines_version',s.guidelines_version,
    'membership',case when m.banned_permanently or m.banned_until > now() or exists(select 1 from public.community_bans b where b.user_id=u and (b.banned_permanently or b.banned_until>now())) then 'paused'
      when m.user_id is null or not m.confirmed_adult or m.accepted_guidelines_version<>s.guidelines_version then 'guidelines_required' else 'active' end);
end $$;
create or replace function public.accept_community_guidelines(is_adult boolean, expected_version integer default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); s public.community_settings%rowtype; m public.community_members%rowtype;
begin
  if u is null then raise exception 'community_sign_in_required' using errcode='42501'; end if;
  select * into s from public.community_settings where singleton for share;
  if not s.community_enabled then raise exception 'community_paused' using errcode='42501'; end if;
  if is_adult is distinct from true then raise exception 'community_adult_confirmation_required' using errcode='42501'; end if;
  if expected_version is distinct from s.guidelines_version then raise exception 'community_guidelines_changed' using errcode='42501'; end if;
  -- Upsert preserves bans; its row lock prevents concurrent acceptance clearing them.
  insert into public.community_members(user_id,accepted_guidelines_version,confirmed_adult)
    values(u,s.guidelines_version,true) on conflict(user_id) do update
    set accepted_guidelines_version=excluded.accepted_guidelines_version,confirmed_adult=true,accepted_at=now()
    returning * into m;
  if m.banned_permanently or m.banned_until > now() or exists(select 1 from public.community_bans b where b.user_id=u and (b.banned_permanently or b.banned_until>now())) then raise exception 'community_account_paused' using errcode='42501'; end if;
  return jsonb_build_object('accepted',true,'guidelines_version',s.guidelines_version);
end $$;
create or replace function public.get_community_presets()
returns table(id uuid,body text) language plpgsql security definer set search_path = '' as $$
begin
  perform public.community_require_member();
  return query select p.id,p.body from public.community_presets p where p.active order by p.body;
end $$;
create or replace function public.submit_hard_day(body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := public.community_require_member(); screened text; message uuid; new_status text;
begin
  screened := public.screen_community_text(body);
  if screened='reject' then return jsonb_build_object('code','please_edit','show_support',false); end if;
  if not public.community_take_daily_slot('hard_day',u) then return jsonb_build_object('code','daily_limit','show_support',screened='urgent'); end if;
  new_status := case when screened='urgent' then 'urgent_review' else 'pending' end;
  insert into public.community_messages(author_id,kind,body,status,safety_hold) values(u,'hard_day',btrim(body),new_status,screened='urgent') returning id into message;
  return jsonb_build_object('code',case when screened='urgent' then 'not_shared_support' else 'waiting_review' end,
    'id',message,'show_support',screened='urgent');
end $$;
create or replace function public.send_encouragement(parent_id uuid,body text,preset_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := public.community_require_member(); screened text; message uuid; new_status text; target public.community_messages%rowtype;
begin
  if parent_id is not null then
    select * into target from public.community_messages m where m.id=send_encouragement.parent_id for share;
    if not found or target.kind<>'hard_day' or target.status<>'approved' or target.author_id=u
      or exists(select 1 from public.community_hidden_for_user h where h.user_id=u and h.message_id=parent_id)
      or exists(select 1 from public.community_reports r where r.reporter_id=u and r.message_id=parent_id) then
      return jsonb_build_object('code','message_unavailable','show_support',false);
    end if;
  end if;
  if preset_id is not null then
    if not exists(select 1 from public.community_presets p where p.id=preset_id and p.active and p.body=send_encouragement.body) then
      return jsonb_build_object('code','preset_mismatch','show_support',false);
    end if;
    screened := 'ok'; new_status := 'approved';
  else
    screened := public.screen_community_text(body);
    if screened='reject' then return jsonb_build_object('code','please_edit','show_support',false); end if;
    new_status := case when screened='urgent' then 'urgent_review' else 'pending' end;
  end if;
  if not public.community_take_daily_slot('encouragement',u) then return jsonb_build_object('code','daily_limit','show_support',screened='urgent'); end if;
  insert into public.community_messages(author_id,kind,parent_id,body,preset_id,status,safety_hold)
    values(u,'encouragement',parent_id,btrim(body),preset_id,new_status,screened='urgent') returning id into message;
  return jsonb_build_object('code',case when screened='urgent' then 'not_shared_support' when new_status='approved' then 'sent' else 'waiting_review' end,
    'id',message,'show_support',screened='urgent');
end $$;
-- This predicate is internal. A guessed UUID never grants access to a private reply.
create or replace function public.community_can_view(message uuid,u uuid)
returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.community_messages m where m.id=message and m.status='approved' and m.author_id<>u
   and (m.kind='hard_day' or m.parent_id is null or exists(select 1 from public.community_messages p
     where p.id=m.parent_id and p.kind='hard_day' and p.status='approved' and p.author_id=u)));
$$;
create or replace function public.community_day_label(created timestamptz)
returns text language plpgsql stable security definer set search_path = '' as $$
declare zone text; today date; posted date;
begin
 select p.timezone into zone from public.profiles p where p.id=auth.uid();
 if zone is null or not exists(select 1 from pg_catalog.pg_timezone_names where name=zone) then zone := 'UTC'; end if;
 today := (now() at time zone zone)::date;
 posted := (created at time zone zone)::date;
 return case when posted=today then 'today' when posted>=today-6 then 'this week' else 'earlier' end;
end $$;
create or replace function public.get_next_message_to_support()
returns table(id uuid,body text,day_label text) language plpgsql security definer set search_path = '' as $$
declare u uuid := public.community_require_member();
begin
 return query select m.id,m.body,public.community_day_label(m.created_at)
 from public.community_messages m where m.kind='hard_day' and m.status='approved' and m.author_id<>u
   and not exists(select 1 from public.community_hidden_for_user h where h.user_id=u and h.message_id=m.id)
   and not exists(select 1 from public.community_reports r where r.reporter_id=u and r.message_id=m.id)
   and not exists(select 1 from public.community_messages e where e.author_id=u and e.parent_id=m.id)
 order by random() limit 1;
end $$;
create or replace function public.get_random_encouragement()
returns table(id uuid,body text,day_label text) language plpgsql security definer set search_path = '' as $$
declare u uuid := public.community_require_member();
begin
 return query select m.id,m.body,public.community_day_label(m.created_at)
 from public.community_messages m where m.kind='encouragement' and m.parent_id is null and m.status='approved' and m.author_id<>u
   and not exists(select 1 from public.community_hidden_for_user h where h.user_id=u and h.message_id=m.id)
   and not exists(select 1 from public.community_reports r where r.reporter_id=u and r.message_id=m.id)
 order by random() limit 1;
end $$;
create or replace function public.get_my_messages(page_offset integer default 0,page_limit integer default 50)
returns table(id uuid,kind text,body text,status text,parent_id uuid,day_label text) language plpgsql security definer set search_path = '' as $$
declare u uuid := public.community_require_member();
begin
 return query select m.id,m.kind,m.body,m.status,m.parent_id,
   public.community_day_label(m.created_at)
 from public.community_messages m where (m.kind='hard_day' and m.author_id=u)
   or (m.kind='encouragement' and m.status='approved' and exists(select 1 from public.community_messages p
     where p.id=m.parent_id and p.author_id=u and p.kind='hard_day' and p.status='approved')
     and not exists(select 1 from public.community_hidden_for_user h where h.user_id=u and h.message_id=m.id)
     and not exists(select 1 from public.community_reports r where r.reporter_id=u and r.message_id=m.id))
 order by m.created_at desc, m.id
 limit greatest(1,least(coalesce(page_limit,50),100)) offset greatest(0,coalesce(page_offset,0));
end $$;
create or replace function public.report_message(message_id uuid,reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := public.community_require_member(); threshold integer;
begin
 if reason is null or reason not in ('contact_details','names_someone','abusive','reconcile_pressure','spam','other','urgent_support') then
   return jsonb_build_object('code','choose_reason'); end if;
 -- Lock target so concurrent reports cannot miss the hiding threshold.
 perform 1 from public.community_messages m where m.id=message_id for update;
 if not public.community_can_view(message_id,u) then return jsonb_build_object('code','message_unavailable'); end if;
 insert into public.community_reports(message_id,reporter_id,reason) values(message_id,u,reason) on conflict do nothing;
 select report_hide_threshold into threshold from public.community_settings where singleton;
 if (select count(*) from public.community_reports r where r.message_id=report_message.message_id and r.resolved_at is null)>=threshold then
   update public.community_messages m set status='hidden' where m.id=message_id;
 end if;
 return jsonb_build_object('code','reported');
end $$;
create or replace function public.hide_message_for_me(message_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := public.community_require_member();
begin
 if not public.community_can_view(message_id,u) then return jsonb_build_object('code','message_unavailable'); end if;
 insert into public.community_hidden_for_user(user_id,message_id) values(u,message_id) on conflict do nothing;
 return jsonb_build_object('code','hidden');
end $$;
-- Cleanup must remain available when paused, banned or guidelines are out of date.
create or replace function public.delete_my_message(message_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
 if u is null then raise exception 'community_sign_in_required' using errcode='42501'; end if;
 delete from public.community_messages m where m.id=message_id and m.author_id=u;
 return jsonb_build_object('code','deleted');
end $$;
create or replace function public.leave_community()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
 if u is null then raise exception 'community_sign_in_required' using errcode='42501'; end if;
 perform 1 from public.community_members where user_id=u for update;
 delete from public.community_messages where author_id=u;
 delete from public.community_reports where reporter_id=u;
 delete from public.community_hidden_for_user where user_id=u;
 delete from public.community_members where user_id=u;
 return jsonb_build_object('code','left');
end $$;

create or replace function public.is_moderator()
returns boolean language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists(select 1 from public.moderators where user_id=auth.uid());
$$;
create or replace function public.list_moderation_queue(queue_limit integer default 50)
returns table(id uuid,kind text,body text,status text,created_at timestamptz,report_count bigint,parent_text text)
language plpgsql security definer set search_path = '' as $$
begin
 perform public.community_require_moderator();
 return query select m.id,m.kind,m.body,m.status,m.created_at,
   (select count(*) from public.community_reports r where r.message_id=m.id and r.resolved_at is null),p.body
 from public.community_messages m left join public.community_messages p on p.id=m.parent_id
 where m.status in ('urgent_review','pending','hidden')
 order by case m.status when 'urgent_review' then 0 when 'pending' then 1 else 2 end,m.created_at,m.id
 limit greatest(1,least(coalesce(queue_limit,50),100));
end $$;
create or replace function public.review_message(message_id uuid,action text,reason_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare moderator uuid := public.community_require_moderator(); target public.community_messages%rowtype; new_status text; screened text;
begin
 if action is null or action not in ('approve','reject','hide') or reason_code is null
   or reason_code not in ('reviewed','contact_details','names_someone','abusive','reconcile_pressure','spam','other','urgent_support') then
   return jsonb_build_object('code','invalid_review'); end if;
 select * into target from public.community_messages m where m.id=message_id for update;
 if not found then return jsonb_build_object('code','message_unavailable'); end if;
 if action='approve' then
   screened := public.community_screen_text(target.body);
   if screened='urgent' then
     update public.community_messages m set status='urgent_review',safety_hold=true where m.id=message_id;
     insert into public.moderation_log(message_id,moderator_id,action,reason_code) values(message_id,moderator,'hide','urgent_support');
     return jsonb_build_object('code','cannot_approve');
   elsif screened<>'ok' then return jsonb_build_object('code','cannot_approve'); end if;
   -- Urgent items are never publishable, even through moderator RPCs.
   if target.safety_hold or target.status not in ('pending','hidden') or exists(select 1 from public.community_members m
     where m.user_id=target.author_id and (m.banned_permanently or m.banned_until>now())) then
     return jsonb_build_object('code','cannot_approve'); end if;
   if target.parent_id is not null and not exists(select 1 from public.community_messages p where p.id=target.parent_id and p.status='approved') then
     return jsonb_build_object('code','cannot_approve'); end if;
   new_status := 'approved';
 elsif action='reject' then new_status := 'rejected'; else new_status := 'hidden'; end if;
 -- Never turn an urgent item into a publishable hidden item.
 if target.safety_hold and action='hide' then new_status := 'urgent_review'; end if;
 update public.community_messages m set status=new_status,reviewed_at=now(),
   reject_reason=case when action='reject' then reason_code else null end where m.id=message_id;
 update public.community_reports r set resolved_at=now() where r.message_id=review_message.message_id and r.resolved_at is null;
 insert into public.moderation_log(message_id,moderator_id,action,reason_code) values(message_id,moderator,action,reason_code);
 return jsonb_build_object('code','reviewed');
end $$;
create or replace function public.ban_author_of_message(message_id uuid,duration_days integer default null,permanent boolean default false,reason_code text default 'other')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare moderator uuid := public.community_require_moderator(); target_owner uuid;
begin
 if reason_code is null or reason_code not in ('contact_details','names_someone','abusive','reconcile_pressure','spam','other','urgent_support')
   or permanent is null or (not permanent and (duration_days is null or duration_days not between 1 and 3650)) then
   return jsonb_build_object('code','invalid_ban'); end if;
 select author_id into target_owner from public.community_messages m where m.id=message_id;
 if not found then return jsonb_build_object('code','message_unavailable'); end if;
 insert into public.community_bans(user_id,banned_until,banned_permanently)
 values(target_owner,case when permanent then null else now()+make_interval(days=>duration_days) end,permanent)
 on conflict(user_id) do update set banned_permanently=public.community_bans.banned_permanently or excluded.banned_permanently,
 banned_until=greatest(public.community_bans.banned_until,excluded.banned_until);
 -- Same member lock as submissions. Ban never downgrades a longer/permanent ban.
 update public.community_members m set banned_permanently=m.banned_permanently or permanent,
   banned_until=case when permanent then m.banned_until else greatest(m.banned_until,now()+make_interval(days=>duration_days)) end
 where m.user_id=target_owner;
 update public.community_messages m set status='hidden' where m.author_id=target_owner and m.status in ('pending','approved');
 insert into public.moderation_log(message_id,moderator_id,action,reason_code) values(message_id,moderator,'ban',reason_code);
 return jsonb_build_object('code','author_paused');
end $$;
create or replace function public.set_community_enabled(enabled boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
 perform public.community_require_moderator(true);
 if enabled is null then raise exception 'community_invalid_setting' using errcode='22023'; end if;
 update public.community_settings set community_enabled=enabled where singleton;
 return enabled;
end $$;

-- Revoke PostgreSQL's default PUBLIC execute privilege, including private helpers.
do $$ declare f record; begin
 for f in select p.oid::regprocedure signature from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname in (
   'community_require_member','community_require_moderator','community_day_label','community_screen_text','community_normalize_text','community_take_daily_slot','community_can_view',
   'screen_community_text','get_community_status','accept_community_guidelines','get_community_presets','submit_hard_day','send_encouragement',
   'get_next_message_to_support','get_random_encouragement','get_my_messages','report_message','hide_message_for_me','delete_my_message',
   'leave_community','is_moderator','list_moderation_queue','review_message','ban_author_of_message','set_community_enabled') loop
   execute format('revoke all on function %s from public, anon, authenticated',f.signature);
 end loop;
end $$;
grant execute on function public.screen_community_text(text),public.get_community_status(),public.accept_community_guidelines(boolean,integer),
 public.get_community_presets(),public.submit_hard_day(text),public.send_encouragement(uuid,text,uuid),
 public.get_next_message_to_support(),public.get_random_encouragement(),public.get_my_messages(integer,integer),public.report_message(uuid,text),
 public.hide_message_for_me(uuid),public.delete_my_message(uuid),public.leave_community(),public.is_moderator(),
 public.list_moderation_queue(integer),public.review_message(uuid,text,text),public.ban_author_of_message(uuid,integer,boolean,text),
 public.set_community_enabled(boolean) to authenticated;
commit;
