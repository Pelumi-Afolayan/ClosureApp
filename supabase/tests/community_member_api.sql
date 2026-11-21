-- Run after the stage-A and stage-B community migrations, as SQL Editor owner.
-- Synthetic auth fixtures only; no emails/tokens or existing messages are read.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 h1 uuid:=gen_random_uuid(); h2 uuid:=gen_random_uuid(); own_post uuid:=gen_random_uuid();
 standalone uuid:=gen_random_uuid(); private_reply uuid:=gen_random_uuid();
 response jsonb; returned_id uuid;
begin
 insert into auth.users(id,created_at) values(a,now()),(b,now()),(c,now());
 insert into public.profiles(id,preferred_name,timezone) values(a,'Synthetic member A','UTC'),(b,'Synthetic member B','UTC'),(c,'Synthetic outsider','UTC');
 insert into public.community_members(user_id,accepted_guidelines_version,confirmed_adult) values(a,1,true),(b,1,true);
 update public.community_settings set community_enabled=true,guidelines_version=1;
 insert into public.community_messages(id,author_id,kind,body,status) values
   (h1,b,'hard_day','Synthetic first post','approved'),(h2,b,'hard_day','Synthetic second post','approved'),
   (own_post,a,'hard_day','Synthetic own post','approved'),(standalone,b,'encouragement','Synthetic standalone word','approved');
 insert into public.community_messages(id,author_id,kind,parent_id,body,status)
   values(private_reply,b,'encouragement',own_post,'Synthetic private reply','approved');
 perform set_config('request.jwt.claim.sub',a::text,true);
 execute 'set local role authenticated';
 response:=public.get_community_status();
 if response->>'joined'<>'true' then raise exception 'Joined state missing.'; end if;
 if response::text ~ '"(user_id|author_id|reporter_id|moderator_id)"' or position(a::text in response::text)>0 then raise exception 'Status leaked identity.'; end if;
 select id into returned_id from public.get_next_message_to_support_except(h1);
 if returned_id is distinct from h2 then raise exception 'Skip did not exclude current post.'; end if;
 if exists(select 1 from public.get_random_encouragement_except(standalone)) then raise exception 'Excluded/private message was returned.'; end if;
 select id into returned_id from public.get_random_encouragement_except(null);
 if returned_id is distinct from standalone then raise exception 'Standalone selection failed.'; end if;
 perform set_config('request.jwt.claim.sub',c::text,true);
 begin perform public.get_next_message_to_support_except(null); raise exception 'Nonmember skip allowed.'; exception when insufficient_privilege then null; end;
 begin perform public.get_random_encouragement_except(null); raise exception 'Nonmember receive allowed.'; exception when insufficient_privilege then null; end;
 execute 'reset role';
 if exists(select 1 from public.community_hidden_for_user where user_id=a) or exists(select 1 from public.community_reports where reporter_id=a) then
   raise exception 'Viewing created tracking rows.'; end if;
 insert into public.community_bans(user_id,banned_permanently) values(a,true);
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',a::text,true);
 begin perform public.get_next_message_to_support_except(null); raise exception 'Ban bypassed through skip API.'; exception when insufficient_privilege then null; end;
 perform public.leave_community();
 response:=public.get_community_status();
 if response->>'joined'<>'false' or response->>'membership'<>'paused' then raise exception 'Left-but-banned state is inaccurate.'; end if;
 execute 'reset role'; update public.community_settings set community_enabled=false;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',b::text,true);
 begin perform public.get_random_encouragement_except(null); raise exception 'Paused switch bypassed.'; exception when insufficient_privilege then null; end;
 execute 'reset role';
 if has_function_privilege('anon','public.get_next_message_to_support_except(uuid)','execute')
   or has_function_privilege('anon','public.get_random_encouragement_except(uuid)','execute') then raise exception 'Anonymous access granted.'; end if;
end $$;
select 'Community member API checks passed (all fixtures roll back)' as result;
rollback;
