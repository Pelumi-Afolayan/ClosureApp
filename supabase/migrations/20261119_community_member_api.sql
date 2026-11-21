-- Stage B API additions. Run after 20261118_community_stage_a.sql. Safe to rerun.
-- Feature switch is not changed. These functions store no viewing history.
begin;
create or replace function public.get_community_status()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); s public.community_settings%rowtype; m public.community_members%rowtype;
begin
  if u is null then raise exception 'community_sign_in_required' using errcode='42501'; end if;
  select * into s from public.community_settings where singleton;
  select * into m from public.community_members where user_id=u;
  return jsonb_build_object('enabled',s.community_enabled,'guidelines_version',s.guidelines_version,
    'joined',m.user_id is not null,'membership',case when m.banned_permanently or m.banned_until > now() or exists(select 1 from public.community_bans b where b.user_id=u and (b.banned_permanently or b.banned_until>now())) then 'paused'
      when m.user_id is null or not m.confirmed_adult or m.accepted_guidelines_version<>s.guidelines_version then 'guidelines_required' else 'active' end);
end $$;
create or replace function public.get_next_message_to_support_except(excluded_id uuid)
returns table(id uuid,body text,day_label text) language plpgsql security definer set search_path = '' as $$
declare u uuid := public.community_require_member();
begin
 return query select m.id,m.body,public.community_day_label(m.created_at)
 from public.community_messages m where m.kind='hard_day' and m.status='approved' and m.author_id<>u and m.id is distinct from excluded_id
   and not exists(select 1 from public.community_hidden_for_user h where h.user_id=u and h.message_id=m.id)
   and not exists(select 1 from public.community_reports r where r.reporter_id=u and r.message_id=m.id)
   and not exists(select 1 from public.community_messages e where e.author_id=u and e.parent_id=m.id)
 order by random() limit 1;
end $$;
create or replace function public.get_random_encouragement_except(excluded_id uuid)
returns table(id uuid,body text,day_label text) language plpgsql security definer set search_path = '' as $$
declare u uuid := public.community_require_member();
begin
 return query select m.id,m.body,public.community_day_label(m.created_at)
 from public.community_messages m where m.kind='encouragement' and m.parent_id is null and m.status='approved' and m.author_id<>u and m.id is distinct from excluded_id
   and not exists(select 1 from public.community_hidden_for_user h where h.user_id=u and h.message_id=m.id)
   and not exists(select 1 from public.community_reports r where r.reporter_id=u and r.message_id=m.id)
 order by random() limit 1;
end $$;

revoke all on function public.get_community_status(),public.get_next_message_to_support_except(uuid),public.get_random_encouragement_except(uuid) from public,anon,authenticated;
grant execute on function public.get_community_status(),public.get_next_message_to_support_except(uuid),public.get_random_encouragement_except(uuid) to authenticated;
commit;
