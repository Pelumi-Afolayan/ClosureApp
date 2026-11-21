-- Run only on an isolated test project, after stages A, B and C. All fixtures roll back.
begin;
do $$
declare member_id uuid:=gen_random_uuid(); moderator_id uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid();
 post_id uuid:=gen_random_uuid(); urgent_id uuid:=gen_random_uuid(); hidden_id uuid:=gen_random_uuid();
 old_rejected uuid:=gen_random_uuid(); new_rejected uuid:=gen_random_uuid(); old_pending uuid:=gen_random_uuid();
 response jsonb; records jsonb; n integer;
begin
 insert into auth.users(id,created_at) values(member_id,now()),(moderator_id,now()),(owner_id,now());
 insert into public.profiles(id,preferred_name,timezone) values(member_id,'Synthetic member','UTC');
 insert into public.community_members(user_id,accepted_guidelines_version,confirmed_adult) values(member_id,1,true);
 insert into public.moderators(user_id,is_owner) values(moderator_id,false),(owner_id,true);
 insert into public.community_messages(id,author_id,kind,body,status,created_at,safety_hold) values
 (post_id,member_id,'hard_day','Synthetic pending','pending',now()-interval '26 hours',false),
 (urgent_id,member_id,'hard_day','Synthetic urgent hold','urgent_review',now(),true),
 (hidden_id,member_id,'hard_day','Synthetic hidden','hidden',now(),false),
 (old_rejected,member_id,'hard_day','Synthetic expired rejection','rejected',now()-interval '70 days',false),
 (new_rejected,member_id,'hard_day','Synthetic recent rejection','rejected',now()-interval '70 days',false),
 (old_pending,member_id,'hard_day','Synthetic pending must stay','pending',now()-interval '80 days',false);
 update public.community_messages set reviewed_at=now()-interval '31 days' where id=old_rejected;
 update public.community_messages set reviewed_at=now()-interval '1 day' where id=new_rejected;
 -- Full statistics must not be truncated to the 50-item display limit.
 insert into public.community_messages(author_id,kind,body,status)
 select member_id,'hard_day','Synthetic queue item','pending' from generate_series(1,55);
 perform set_config('request.jwt.claim.sub',member_id::text,true);
 execute 'set local role authenticated';
 if public.is_moderator() then raise exception 'Member was a moderator.'; end if;
 begin perform public.get_moderation_context(); raise exception 'Member context access allowed.'; exception when insufficient_privilege then null; end;
 begin perform public.list_moderation_queue(); raise exception 'Member queue access allowed.'; exception when insufficient_privilege then null; end;
 begin perform public.review_message(post_id,'approve','reviewed'); raise exception 'Member review allowed.'; exception when insufficient_privilege then null; end;
 begin perform public.ban_author_of_message(post_id,7,false,'other'); raise exception 'Member ban allowed.'; exception when insufficient_privilege then null; end;
 begin perform public.set_community_enabled(true); raise exception 'Member switch allowed.'; exception when insufficient_privilege then null; end;
 begin perform public.community_retention_cleanup(); raise exception 'Client retention allowed.'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',moderator_id::text,true);
 if not public.is_moderator() then raise exception 'Moderator denied.'; end if;
 response:=public.get_moderation_context();
 if (response->>'is_owner')::boolean or (response->>'waiting')::integer<59 then raise exception 'Stats/owner flag wrong.'; end if;
 if response::text ~ '"(user_id|author_id|moderator_id|reporter_id)"' or position(member_id::text in response::text)>0 then raise exception 'Context leaked identity.'; end if;
 select coalesce(jsonb_agg(to_jsonb(q)),'[]') into records from public.list_moderation_queue(50) q;
 if jsonb_array_length(records)<>50 or records->0->>'id'<>urgent_id::text then raise exception 'Queue size or priority wrong.'; end if;
 if records::text ~ '"(user_id|author_id|moderator_id|reporter_id)"' or position(member_id::text in records::text)>0 then raise exception 'Queue leaked identity.'; end if;
 begin perform public.set_community_enabled(true); raise exception 'Regular moderator toggled switch.'; exception when insufficient_privilege then null; end;
 begin perform public.community_retention_cleanup(); raise exception 'Moderator called retention.'; exception when insufficient_privilege then null; end;
 if public.review_message(urgent_id,'approve','reviewed')->>'code'<>'cannot_approve' then raise exception 'Urgent item approved.'; end if;
 perform public.review_message(urgent_id,'reject','urgent_support');
 perform public.review_message(hidden_id,'hide','other');
 if exists(select 1 from public.list_moderation_queue(100) where id in (urgent_id,hidden_id)) then raise exception 'Completed review stuck in queue.'; end if;
 perform public.review_message(post_id,'approve','reviewed');
 if exists(select 1 from public.list_moderation_queue(100) where id=post_id) then raise exception 'Approval stuck in queue.'; end if;
 execute 'reset role';
 -- A new report on an approved message must bring it back into the queue.
 insert into public.community_reports(message_id,reporter_id,reason) values(post_id,owner_id,'other');
 execute 'set local role authenticated';
 if not exists(select 1 from public.list_moderation_queue(100) where id=post_id and report_count=1) then raise exception 'New report missing from queue.'; end if;
 perform public.review_message(post_id,'hide','other');
 if exists(select 1 from public.list_moderation_queue(100) where id=post_id) then raise exception 'Resolved report stuck in queue.'; end if;
 response:=public.ban_author_of_message(post_id,30,false,'other');
 if response <> '{"code":"author_paused"}'::jsonb then raise exception 'Anonymous ban contract failed.'; end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 if not (public.get_moderation_context()->>'is_owner')::boolean then raise exception 'Owner missing.'; end if;
 perform public.set_community_enabled(true); perform public.set_community_enabled(false);
 -- Revoked moderator role is checked on the next request, not trusted from client state.
 execute 'reset role'; delete from public.moderators where user_id=moderator_id;
 execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub',moderator_id::text,true);
 begin perform public.get_moderation_context(); raise exception 'Revoked moderator context allowed.'; exception when insufficient_privilege then null; end;
 begin perform public.review_message(post_id,'approve','reviewed'); raise exception 'Revoked moderator review allowed.'; exception when insufficient_privilege then null; end;
 execute 'reset role';
 insert into public.moderation_log(moderator_id,action,reason_code,created_at) values
 (owner_id,'hide','other',now()-interval '13 months'),(owner_id,'hide','other',now()-interval '11 months');
 insert into public.community_reports(message_id,reporter_id,reason,resolved_at) values
 (old_pending,owner_id,'other',now()-interval '91 days'),(old_pending,moderator_id,'other',null),
 (new_rejected,owner_id,'other',now()-interval '89 days');
 insert into public.community_daily_usage(user_id,usage_date,kind,created_at) values
 (member_id,current_date,'hard_day',now()-interval '49 hours'),(member_id,current_date,'hard_day',now()-interval '47 hours');
 insert into public.community_bans(user_id,banned_until) values (moderator_id,now()-interval '1 day');
 insert into public.community_bans(user_id,banned_permanently) values(owner_id,true);
 execute 'set local role service_role'; perform public.community_retention_cleanup(); execute 'reset role';
 if exists(select 1 from public.community_messages where id=old_rejected) then raise exception 'Old rejection retained.'; end if;
 if not exists(select 1 from public.community_messages where id=new_rejected) or not exists(select 1 from public.community_messages where id=old_pending) then raise exception 'Recent review or pending text deleted.'; end if;
 if exists(select 1 from public.moderation_log l where l.moderator_id=owner_id and created_at<now()-interval '12 months') or not exists(select 1 from public.moderation_log l where l.moderator_id=owner_id and created_at<now()-interval '10 months') then raise exception 'Audit retention failed.'; end if;
 if exists(select 1 from public.community_reports where message_id=old_pending and reporter_id=owner_id) or not exists(select 1 from public.community_reports where message_id=old_pending and reporter_id=moderator_id and resolved_at is null) or not exists(select 1 from public.community_reports where message_id=new_rejected) then raise exception 'Report retention failed.'; end if;
 select count(*) into n from public.community_daily_usage where user_id=member_id;
 if n<>1 then raise exception 'Operational sending retention failed.'; end if;
 if exists(select 1 from public.community_bans where user_id=moderator_id) or not exists(select 1 from public.community_bans where user_id=owner_id and banned_permanently) or not exists(select 1 from public.community_bans where user_id=member_id) then raise exception 'Ban retention failed.'; end if;
 if has_function_privilege('anon','public.get_moderation_context()','execute') or has_function_privilege('authenticated','public.community_retention_cleanup()','execute') then raise exception 'Extra privilege granted.'; end if;
 perform set_config('request.jwt.claim.sub','',true); execute 'set local role anon';
 begin perform public.get_moderation_context(); raise exception 'Anonymous context allowed.'; exception when insufficient_privilege then null; end;
 execute 'reset role';
end $$;
select 'Community moderation and retention checks passed (all fixtures roll back)' as result;
rollback;
