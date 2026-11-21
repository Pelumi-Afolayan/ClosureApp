-- Run the WHOLE file after 20261118_community_stage_a.sql as the project owner.
-- Self-contained SYNTHETIC auth fixtures, no emails/tokens/private writing.
-- All accounts, settings, test posts and role changes roll back. Prefer a test project.
begin;
create temporary table community_test_accounts(label text primary key,id uuid not null) on commit drop;
insert into community_test_accounts values ('a',gen_random_uuid()),('b',gen_random_uuid()),
 ('c',gen_random_uuid()),('outsider',gen_random_uuid()),('mod',gen_random_uuid()),('owner',gen_random_uuid());
create function pg_temp.community_assert_public(payload jsonb) returns void language plpgsql as $$
declare account record;
begin
 if payload::text ~ '"(author_id|user_id|reporter_id|moderator_id)"' then raise exception 'Identity field returned.'; end if;
 for account in select id from community_test_accounts loop
   if position(account.id::text in coalesce(payload::text,''))>0 then raise exception 'User identifier returned.'; end if;
 end loop;
end $$;
grant select on community_test_accounts to authenticated;

do $$
declare
 a uuid := (select id from community_test_accounts where label='a');
 b uuid := (select id from community_test_accounts where label='b');
 c uuid := (select id from community_test_accounts where label='c');
 d uuid := (select id from community_test_accounts where label='outsider');
 moderator uuid := (select id from community_test_accounts where label='mod');
 owner_id uuid := (select id from community_test_accounts where label='owner');
 ha uuid; hb uuid; urgent_id uuid; extra uuid; reply_id uuid; custom_reply uuid; standalone uuid; preset uuid;
 response jsonb; records jsonb; before_count integer; after_count integer; item text; t text; col text;
begin
 insert into auth.users(id,created_at) select id,now() from community_test_accounts;
 insert into public.profiles(id,preferred_name,timezone) select id,'Synthetic community fixture','Africa/Lagos' from community_test_accounts;
 insert into public.moderators(user_id,is_owner) values(moderator,false),(owner_id,true);
 select id into preset from public.community_presets where body='One day at a time.';

 -- All eleven tables are locked, even for a moderator; RLS is enabled.
 foreach t in array array['community_settings','community_members','community_presets','community_messages','community_reports',
   'community_hidden_for_user','community_blocklist','community_bans','community_daily_usage','moderators','moderation_log'] loop
   if has_table_privilege('authenticated','public.'||t,'select,insert,update,delete') or has_table_privilege('anon','public.'||t,'select,insert,update,delete') then
     raise exception 'Direct table access was granted: %',t; end if;
   if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass) then raise exception 'RLS missing: %',t; end if;
 end loop;

 update public.community_settings set community_enabled=false,max_hard_day_per_day=2,max_encouragements_per_day=10,report_hide_threshold=3,guidelines_version=1;
 perform set_config('request.jwt.claim.sub',a::text,true);
 execute 'set local role authenticated';
 if (public.get_community_status()->>'enabled')::boolean then raise exception 'Feature should be paused.'; end if;
 begin perform public.accept_community_guidelines(true); raise exception 'Joined while paused.'; exception when insufficient_privilege then null; end;
 begin perform public.submit_hard_day('Synthetic day'); raise exception 'Posted while paused.'; exception when insufficient_privilege then null; end;
 execute 'reset role';
 update public.community_settings set community_enabled=true;
 execute 'set local role authenticated';
 begin perform public.get_random_encouragement(); raise exception 'Nonmember read allowed.'; exception when insufficient_privilege then null; end;
 begin perform public.accept_community_guidelines(false); raise exception 'Adult confirmation bypassed.'; exception when insufficient_privilege then null; end;
 response := public.accept_community_guidelines(true,1); perform pg_temp.community_assert_public(response);
 if response->>'accepted'<>'true' then raise exception 'Could not accept guidelines.'; end if;
 perform set_config('request.jwt.claim.sub',b::text,true); perform public.accept_community_guidelines(true,1);
 perform set_config('request.jwt.claim.sub',c::text,true); perform public.accept_community_guidelines(true,1);
 perform set_config('request.jwt.claim.sub',a::text,true);
 execute 'reset role';
 update public.community_settings set guidelines_version=2;
 execute 'set local role authenticated';
 begin perform public.submit_hard_day('Synthetic day'); raise exception 'Stale guidelines allowed.'; exception when insufficient_privilege then null; end;
 begin perform public.accept_community_guidelines(true,1); raise exception 'Stale acceptance allowed.'; exception when insufficient_privilege then null; end;
 perform public.accept_community_guidelines(true,2);
 execute 'reset role';
 update public.community_settings set guidelines_version=1;
 update public.community_members set accepted_guidelines_version=1 where user_id=a;
 update public.community_members set banned_until=now()+interval '1 day' where user_id=a;
 execute 'set local role authenticated';
 begin perform public.get_my_messages(); raise exception 'Temporary ban bypassed.'; exception when insufficient_privilege then null; end;
 begin perform public.accept_community_guidelines(true,1); raise exception 'Ban cleared by reacceptance.'; exception when insufficient_privilege then null; end;
 execute 'reset role';
 update public.community_members set banned_until=now()-interval '1 second' where user_id=a;
 execute 'set local role authenticated';

 -- Actual PostgreSQL normalization/screening, not a looser client-side mirror.
 foreach item in array array['https://example.com','h t t p s : // example.com','person@example.com',
   '@example_handle','0 8 0 1 2 3 4 5 6 7','０８０１２３４５６７','telegram examplehandle',
   'you are worthless','buy now','person at example dot com'] loop
   if public.screen_community_text(item)<>'reject' then raise exception 'Screening rejection failed.'; end if;
 end loop;
 if public.screen_community_text('person@exa'||chr(8203)||'mple.com')<>'reject' then raise exception 'Zero-width screening failed.'; end if;
 if public.screen_community_text('k1ll my5elf')<>'urgent' or public.screen_community_text('I want to die https://example.com')<>'urgent' then
   raise exception 'Urgent precedence/normalization failed.'; end if;
 if public.screen_community_text('A quiet day would help.')<>'ok' then raise exception 'Benign message rejected.'; end if;
 if public.submit_hard_day(repeat('x',141))->>'code'<>'please_edit' or public.submit_hard_day(E' \n\t ')->>'code'<>'please_edit' then
   raise exception 'Blank/overlong message accepted.'; end if;
 response := public.submit_hard_day('https://example.com'); perform pg_temp.community_assert_public(response);
 if response->>'code'<>'please_edit' then raise exception 'Rejected text stored.'; end if;
 response := public.submit_hard_day('A synthetic difficult day.'); ha := (response->>'id')::uuid;
 if response->>'code'<>'waiting_review' then raise exception 'Custom post auto-published.'; end if;
 perform pg_temp.community_assert_public(response);
 extra := (public.submit_hard_day('Another synthetic difficult day.')->>'id')::uuid;
 perform public.delete_my_message(extra);
 if public.submit_hard_day('Must not bypass the cap.')->>'code'<>'daily_limit' then raise exception 'Deletion bypassed daily cap.'; end if;
 execute 'reset role'; update public.profiles set timezone='Pacific/Kiritimati' where id=a;
 execute 'set local role authenticated';
 if public.submit_hard_day('No timezone reset.')->>'code'<>'daily_limit' then raise exception 'Timezone change reset daily usage.'; end if;
 execute 'reset role'; update public.profiles set timezone='Africa/Lagos' where id=a;
 execute 'set local role authenticated';

 perform set_config('request.jwt.claim.sub',b::text,true);
 hb := (public.submit_hard_day('A second member fixture.')->>'id')::uuid;
 response := public.submit_hard_day('I want to die'); urgent_id := (response->>'id')::uuid;
 perform pg_temp.community_assert_public(response);
 if response->>'show_support'<>'true' or response->>'code'<>'not_shared_support' then raise exception 'Urgent response failed.'; end if;
 if public.submit_hard_day('I want to die')->>'show_support'<>'true' then raise exception 'Support suppressed at daily cap.'; end if;
 if exists(select 1 from public.get_next_message_to_support()) then raise exception 'Pending or urgent post was shown.'; end if;

 -- A normal caller cannot invoke any moderation operation or internal helper.
 if public.is_moderator() then raise exception 'Ordinary member is moderator.'; end if;
 begin perform public.list_moderation_queue(); raise exception 'Moderator queue exposed.'; exception when insufficient_privilege then null; end;
 begin perform public.review_message(ha,'approve','reviewed'); raise exception 'Review privilege exposed.'; exception when insufficient_privilege then null; end;
 begin perform public.ban_author_of_message(ha,7,false,'other'); raise exception 'Ban privilege exposed.'; exception when insufficient_privilege then null; end;
 begin perform public.set_community_enabled(false); raise exception 'Owner setting exposed.'; exception when insufficient_privilege then null; end;
 begin perform public.community_require_member(); raise exception 'Private member helper exposed.'; exception when insufficient_privilege then null; end;
 begin perform public.community_can_view(ha,b); raise exception 'Private identity helper exposed.'; exception when insufficient_privilege then null; end;

 perform set_config('request.jwt.claim.sub',moderator::text,true);
 if not public.is_moderator() then raise exception 'Moderator lookup failed.'; end if;
 select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into records from public.list_moderation_queue() q;
 perform pg_temp.community_assert_public(records);
 if records->0->>'status'<>'urgent_review' then raise exception 'Urgent queue priority failed.'; end if;
 begin perform public.set_community_enabled(false); raise exception 'Nonowner kill switch allowed.'; exception when insufficient_privilege then null; end;
 if public.review_message(urgent_id,'approve','reviewed')->>'code'<>'cannot_approve' then raise exception 'Urgent post was publishable.'; end if;
 perform public.review_message(urgent_id,'reject','urgent_support');
 perform public.review_message(urgent_id,'hide','urgent_support');
 if public.review_message(urgent_id,'approve','reviewed')->>'code'<>'cannot_approve' then raise exception 'Urgent safety hold was bypassed.'; end if;
 -- Newly added filters apply even to text queued before the rule existed.
 execute 'reset role';
 insert into public.community_blocklist(pattern,category,action) values('newlyblockedfixture','spam','reject');
 insert into public.community_messages(author_id,kind,body,status) values(a,'encouragement','newlyblockedfixture','pending') returning id into extra;
 execute 'set local role authenticated';
 if public.review_message(extra,'approve','reviewed')->>'code'<>'cannot_approve' then raise exception 'Current filters ignored during approval.'; end if;
 execute 'reset role'; delete from public.community_messages where id=extra;
 execute 'set local role authenticated';
 response := public.review_message(ha,'approve','reviewed'); perform pg_temp.community_assert_public(response);

 perform set_config('request.jwt.claim.sub',b::text,true);
 select to_jsonb(q) into records from public.get_next_message_to_support() q;
 perform pg_temp.community_assert_public(records);
 if records->>'id'<>ha::text then raise exception 'Approved post unavailable.'; end if;
 if public.send_encouragement(ha,'One day at a time. changed',preset)->>'code'<>'preset_mismatch' then raise exception 'Forged preset auto-approved.'; end if;
 if public.send_encouragement(ha,' One day at a time.',preset)->>'code'<>'preset_mismatch' then raise exception 'Inexact preset auto-approved.'; end if;
 response := public.send_encouragement(ha,'One day at a time.',preset); reply_id := (response->>'id')::uuid;
 perform pg_temp.community_assert_public(response);
 if response->>'code'<>'sent' then raise exception 'Exact preset not immediately sent.'; end if;
 if exists(select 1 from public.get_next_message_to_support()) then raise exception 'Answered post offered again.'; end if;
 standalone := (public.send_encouragement(null,'One day at a time.',preset)->>'id')::uuid;
 response := public.send_encouragement(null,'A custom encouragement.');
 if response->>'code'<>'waiting_review' then raise exception 'Custom encouragement auto-approved.'; end if;
 response := public.send_encouragement(null,'I want to die');
 if response->>'show_support'<>'true' then raise exception 'Urgent encouragement did not offer Support.'; end if;

 perform set_config('request.jwt.claim.sub',a::text,true);
 if public.send_encouragement(ha,'One day at a time.',preset)->>'code'<>'message_unavailable' then raise exception 'Self reply allowed.'; end if;
 if public.send_encouragement(hb,'One day at a time.',preset)->>'code'<>'message_unavailable' then raise exception 'Reply to pending post allowed.'; end if;
 select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into records from public.get_my_messages() q;
 perform pg_temp.community_assert_public(records);
 if not exists(select 1 from jsonb_array_elements(records) e where e->>'id'=reply_id::text) then raise exception 'Recipient did not receive reply.'; end if;
 if (select count(*) from public.get_my_messages(0,1))<>1 or (select count(*) from public.get_my_messages(1,1))<>1 then
   raise exception 'Own-message pagination failed.'; end if;
 perform set_config('request.jwt.claim.sub',c::text,true);
 select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into records from public.get_my_messages() q;
 if exists(select 1 from jsonb_array_elements(records) e where e->>'id'=reply_id::text) then raise exception 'Private reply exposed to unrelated member.'; end if;
 select to_jsonb(q) into records from public.get_random_encouragement() q;
 perform pg_temp.community_assert_public(records);
 if records->>'id'<>standalone::text then raise exception 'Standalone selection exposed another type/status.'; end if;
 if public.report_message(reply_id,'other')->>'code'<>'message_unavailable' then raise exception 'Guessed private reply could be reported.'; end if;
 if public.hide_message_for_me(reply_id)->>'code'<>'message_unavailable' then raise exception 'Guessed private reply could be hidden.'; end if;
 custom_reply := (public.send_encouragement(ha,'A custom reply fixture.')->>'id')::uuid;
 perform set_config('request.jwt.claim.sub',a::text,true);
 if exists(select 1 from public.get_my_messages() q where q.id=custom_reply) then raise exception 'Unreviewed reply was shown.'; end if;
 perform set_config('request.jwt.claim.sub',moderator::text,true); perform public.review_message(custom_reply,'approve','reviewed');
 perform set_config('request.jwt.claim.sub',a::text,true);
 if not exists(select 1 from public.get_my_messages() q where q.id=custom_reply) then raise exception 'Reviewed private reply missing.'; end if;

 -- Inactive preset is not a route around screening/review.
 execute 'reset role';
 update public.community_presets set active=false where id=preset;
 execute 'set local role authenticated';
 if public.send_encouragement(null,'One day at a time.',preset)->>'code'<>'preset_mismatch' then raise exception 'Inactive preset allowed.'; end if;
 execute 'reset role'; update public.community_presets set active=true where id=preset;
 execute 'set local role authenticated';

 -- Three different reporters; repeating one report does not inflate the count.
 response := public.report_message(standalone,'other'); perform pg_temp.community_assert_public(response);
 perform public.report_message(standalone,'other');
 execute 'reset role';
 if (select count(*) from public.community_reports where message_id=standalone)<>1 then raise exception 'Duplicate report counted twice.'; end if;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',c::text,true); perform public.report_message(standalone,'other');
 perform public.hide_message_for_me(ha);
 if exists(select 1 from public.get_next_message_to_support()) then raise exception 'Hidden/answered post was offered.'; end if;
 perform set_config('request.jwt.claim.sub',d::text,true);
 begin perform public.get_my_messages(); raise exception 'Nonmember read allowed.'; exception when insufficient_privilege then null; end;
 perform public.accept_community_guidelines(true,1); perform public.report_message(standalone,'other');
 if exists(select 1 from public.get_random_encouragement()) then raise exception 'Three-report hidden post was shown.'; end if;
 execute 'reset role';
 if (select status from public.community_messages where id=standalone)<>'hidden' then raise exception 'Report threshold did not hide.'; end if;
 -- Distinct rejection and hidden fixtures must also never be discoverable.
 insert into public.community_messages(author_id,kind,body,status) values(b,'encouragement','Synthetic rejected fixture','rejected');
 execute 'set local role authenticated';
 if exists(select 1 from public.get_random_encouragement()) then raise exception 'Rejected fixture leaked.'; end if;

 -- Daily encouragement cap is caller/timezone-based and deletion cannot reset it.
 execute 'reset role'; update public.community_settings set max_encouragements_per_day=1;
 execute 'set local role authenticated';
 extra := (public.send_encouragement(null,'One day at a time.',preset)->>'id')::uuid;
 perform public.delete_my_message(extra);
 if public.send_encouragement(null,'One day at a time.',preset)->>'code'<>'daily_limit' then raise exception 'Encouragement limit bypassed.'; end if;
 perform public.leave_community(); perform public.accept_community_guidelines(true,1);
 if public.send_encouragement(null,'One day at a time.',preset)->>'code'<>'daily_limit' then raise exception 'Rejoining bypassed daily cap.'; end if;
 execute 'reset role'; update public.community_settings set max_encouragements_per_day=10;
 -- Invalid profile timezone is safely treated as UTC, not printed in an error.
 update public.profiles set timezone='Invalid/Synthetic' where id=d;
 execute 'set local role authenticated';
 response := public.submit_hard_day('A UTC fallback fixture.');
 if response->>'code'<>'waiting_review' then raise exception 'Timezone fallback failed.'; end if;
 execute 'reset role';
 if not exists(select 1 from public.community_daily_usage where user_id=d and usage_date=(now() at time zone 'UTC')::date and kind='hard_day') then
   raise exception 'Usage day did not use fallback timezone.'; end if;
 -- Audit normal caller's profile timezone date too.
 if not exists(select 1 from public.community_daily_usage where user_id=a and usage_date=(now() at time zone 'Africa/Lagos')::date) then
   raise exception 'Usage day ignored profile timezone.'; end if;
 execute 'set local role authenticated';

 -- Moderator cannot read locked tables, and banning returns a code only.
 perform set_config('request.jwt.claim.sub',moderator::text,true);
 begin perform count(*) from public.community_messages; raise exception 'Moderator direct read allowed.'; exception when insufficient_privilege then null; end;
 response := public.ban_author_of_message(hb,7,false,'other'); perform pg_temp.community_assert_public(response);
 if response->>'code'<>'author_paused' then raise exception 'Blind ban failed.'; end if;
 execute 'reset role';
 if exists(select 1 from public.community_messages where author_id=b and status in ('pending','approved')) then
   raise exception 'Ban did not hide circulating/pending posts.'; end if;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',b::text,true);
 begin perform public.get_next_message_to_support(); raise exception 'Banned member read allowed.'; exception when insufficient_privilege then null; end;
 perform public.leave_community();
 begin perform public.accept_community_guidelines(true,1); raise exception 'Leaving defeated ban.'; exception when insufficient_privilege then null; end;
 execute 'reset role';
 if exists(select 1 from public.community_members where user_id=b) or exists(select 1 from public.community_messages where author_id=b) then
   raise exception 'Leave did not remove membership and posts.'; end if;
 if not exists(select 1 from public.community_bans where user_id=b) then raise exception 'Ban did not survive leave.'; end if;
 -- Permanent bans remain permanent even after a shorter subsequent ban.
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',moderator::text,true);
 perform public.ban_author_of_message(ha,null,true,'other');
 perform public.ban_author_of_message(ha,7,false,'other');
 execute 'reset role';
 if not (select banned_permanently from public.community_bans where user_id=a) then raise exception 'Permanent ban downgraded.'; end if;
 insert into public.community_bans(user_id,banned_permanently) values(c,true);
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',c::text,true);
 begin perform public.get_random_encouragement(); raise exception 'Permanent ban ignored.'; exception when insufficient_privilege then null; end;

 -- Owner can pause. Reads/sends stop, but moderation and cleanup still work.
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 if public.set_community_enabled(false) then raise exception 'Owner pause failed.'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 begin perform public.get_my_messages(); raise exception 'Kill switch ignored.'; exception when insufficient_privilege then null; end;
 perform public.delete_my_message(ha);
 perform public.leave_community();
 perform set_config('request.jwt.claim.sub',moderator::text,true);
 select coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) into records from public.list_moderation_queue() q;
 perform pg_temp.community_assert_public(records);
 execute 'reset role';
 if exists(select 1 from public.community_messages where id=custom_reply) then raise exception 'Parent deletion left reply behind.'; end if;
 if exists(select 1 from public.community_messages where author_id=a) or exists(select 1 from public.community_members where user_id=a) then
   raise exception 'Leave cleanup failed during pause.'; end if;

 -- Account deletion cascades messages, operational counters, reports, hides and bans.
 insert into public.community_messages(author_id,kind,body) values(c,'hard_day','Cascade fixture');
 insert into public.moderators(user_id) values(c);
 insert into public.moderation_log(moderator_id,action,reason_code) values(c,'hide','other');
 delete from auth.users where id=c;
 for t,col in select * from (values ('community_members','user_id'),('community_messages','author_id'),
   ('community_reports','reporter_id'),('community_hidden_for_user','user_id'),('community_bans','user_id'),
   ('community_daily_usage','user_id'),('moderators','user_id'),('moderation_log','moderator_id')) v(t,col) loop
   execute format('select count(*) from public.%I where %I=$1',t,col) into after_count using c;
   if after_count<>0 then raise exception 'Account deletion orphan in %',t; end if;
 end loop;

 -- No anonymous APIs or direct tables.
 perform set_config('request.jwt.claim.sub','',true);
 execute 'set local role anon';
 begin perform public.get_community_status(); raise exception 'Anonymous status allowed.'; exception when insufficient_privilege then null; end;
 begin perform public.submit_hard_day('Anonymous fixture'); raise exception 'Anonymous posting allowed.'; exception when insufficient_privilege then null; end;
 begin perform public.list_moderation_queue(); raise exception 'Anonymous moderation allowed.'; exception when insufficient_privilege then null; end;
 begin perform count(*) from public.community_messages; raise exception 'Anonymous direct read allowed.'; exception when insufficient_privilege then null; end;
 execute 'reset role';
end $$;
select 'Community privacy and safety checks passed (all fixtures roll back)' as result;
rollback;
