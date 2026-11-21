-- Stage C. Apply after A and B. No feature activation and no direct client table access.
begin;
set local lock_timeout = '5s';

-- A hidden item needs another review only if never reviewed or newly reported.
-- Safety-held urgent items remain in the urgent queue until explicitly rejected.
create or replace function public.list_moderation_queue(queue_limit integer default 50)
returns table(id uuid,kind text,body text,status text,created_at timestamptz,report_count bigint,parent_text text)
language plpgsql security definer set search_path = '' as $$
begin
 perform public.community_require_moderator();
 return query select m.id,m.kind,m.body,m.status,m.created_at,
  (select count(*) from public.community_reports r where r.message_id=m.id and r.resolved_at is null),p.body
 from public.community_messages m left join public.community_messages p on p.id=m.parent_id
 where m.status in ('urgent_review','pending') or exists (
   select 1 from public.community_reports r where r.message_id=m.id and r.resolved_at is null
 ) or (m.status='hidden' and m.reviewed_at is null)
 order by case m.status when 'urgent_review' then 0 when 'pending' then 1 else 2 end,m.created_at,m.id
 limit greatest(1,least(coalesce(queue_limit,50),100));
end $$;

-- One identity-free snapshot: statistics cover the ENTIRE queue, not just the first page.
create or replace function public.get_moderation_context()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare caller uuid := public.community_require_moderator(); result jsonb;
begin
 select jsonb_build_object(
  'is_owner',(select is_owner from public.moderators where user_id=caller),
  'enabled',(select community_enabled from public.community_settings where singleton),
  'waiting',count(*), 'oldest_at',min(case
   when m.status in ('pending','urgent_review') or m.reviewed_at is null then m.created_at
   else (select min(r.created_at) from public.community_reports r where r.message_id=m.id and r.resolved_at is null) end),
  'urgent',count(*) filter(where m.status='urgent_review')) into result
 from public.community_messages m
 where m.status in ('urgent_review','pending') or exists (
  select 1 from public.community_reports r where r.message_id=m.id and r.resolved_at is null
 ) or (m.status='hidden' and m.reviewed_at is null);
 return result;
end $$;

-- No author or message body is copied. Remove the whole old audit row rather than
-- retaining an unexplained action after its reason expires.
create or replace function public.community_retention_cleanup()
returns void language plpgsql security definer set search_path = '' as $$
begin
 delete from public.community_messages where status='rejected'
  and coalesce(reviewed_at,created_at) < now()-interval '30 days';
 delete from public.moderation_log where created_at < now()-interval '12 months';
 delete from public.community_reports where resolved_at < now()-interval '90 days';
 delete from public.community_daily_usage where created_at < now()-interval '48 hours';
 delete from public.community_bans where not banned_permanently and (banned_until is null or banned_until<=now());
 update public.community_members set banned_until=null where not banned_permanently and banned_until<=now();
end $$;
revoke all on function public.get_moderation_context() from public,anon,authenticated;
grant execute on function public.get_moderation_context() to authenticated;
revoke all on function public.community_retention_cleanup() from public,anon,authenticated;
grant execute on function public.community_retention_cleanup() to service_role;
-- list_moderation_queue retains the explicit stage-A authenticated grant.
-- Schedule separately after testing; pg_cron may not be enabled on a fresh project.
commit;
