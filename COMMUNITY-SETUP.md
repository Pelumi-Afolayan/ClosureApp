# Closure Community: setup and launch checks

## State and launch boundary

Stages A, B and C implement the database, member screens, moderator console, retention function and operating documents. Live deployment, the actual scheduled job, online/device verification and the owner’s launch decisions are still outstanding. Keep Community off until those checks are complete. `community_enabled` starts **false**. Rerunning the migration preserves an operator's existing settings; it does not unexpectedly toggle a live feature.

The tests run real PostgreSQL SQL in local PGlite, with a minimal simulated Supabase auth schema. They are not proof of a deployed Supabase/PostgREST configuration or real concurrent sessions. No production SQL has been run by this task.

Support resources in `src/data/supportResources.js` currently have `verified:false`; the generic fallback remains. Real resources must be filled in and verified before Community launches. Local-language filter placeholders are disabled and do not provide protection. Decide staffing, urgent review procedures, terms/privacy and the small-group rollout before launch.

## Use an isolated test database first

A second hosted project is **not required**. For this laptop, use the prepared local workspace and follow `supabase/LOCAL-TESTING.md` as the final technical task after Docker is installed. The hosted-project instructions below are an alternative. Never run fixture SQL against real user data.

1. Apply the core migrations in `supabase/SCHEMA-SETUP.md`.
2. Run the whole `supabase/migrations/20261118_community_stage_a.sql` file as the SQL Editor owner, then run `supabase/migrations/20261119_community_member_api.sql` and `supabase/migrations/20261120_community_moderation.sql` in full, in that order. If rerunning stage A, rerun both follow-ups afterward. It is one transaction and is rerunnable. If it fails, stop; if needed run `rollback;` before retrying.
3. Run the whole `supabase/tests/community_privacy.sql` file, then `supabase/tests/community_member_api.sql` and `supabase/tests/community_moderation.sql`. It creates synthetic auth/profile fixtures with no emails, passwords or real writing and rolls them all back. Use a test project, especially if your project has custom auth triggers not present in this repo. Expected final row: `Community privacy and safety checks passed (all fixtures roll back)`.
4. Test through PostgREST using disposable accounts: the clients must not be able to read tables or call private helper functions; a moderator can use the moderation functions without receiving user IDs. Test two simultaneous sends near each daily limit. Those remote/concurrency checks are still manual.
5. Leave Community off. Applying this migration alone does not make it ready for launch.

Local checks, from the Closure project directory:

```powershell
npm test
npm run lint
npm run build
```

For only the database contract tests:

```powershell
node --test tests/community.test.js
```

## Add the first owner and moderators

Use the project owner's SQL Editor, not a browser client. Replace the placeholder with the UUID of a real, trusted account from Supabase Auth. The project operator may access auth identities; the application moderator APIs never disclose them.

```sql
insert into public.moderators (user_id, is_owner)
values ('REPLACE_WITH_OWNER_AUTH_UUID'::uuid, true)
on conflict (user_id) do update set is_owner = excluded.is_owner;
```

Add a regular moderator separately:

```sql
insert into public.moderators (user_id, is_owner)
values ('REPLACE_WITH_MODERATOR_AUTH_UUID'::uuid, false)
on conflict (user_id) do update set is_owner = excluded.is_owner;
```

To rotate moderators, add and test the replacement first. Ensure at least one trusted owner remains, then remove the former moderator using their auth UUID. Role membership is checked on every moderation request; hiding a frontend link is not authorization. Moderator accounts need no community membership to process the queue while the feature is off.

```sql
delete from public.moderators
where user_id = 'REPLACE_WITH_FORMER_MODERATOR_AUTH_UUID'::uuid;
```

Service-role keys must never go in frontend environment variables. Do not grant direct community-table access to `authenticated` or `anon`, and do not grant execution on the `community_*` helpers.

## Kill switch and guidelines

The owner-only RPC `set_community_enabled(enabled boolean)` is callable only from an authenticated account with `moderators.is_owner=true`. Ordinary moderators cannot toggle it. All normal read/send/report/hide functions check the switch on every request. Moderator tools and personal deletion/leave remain available while paused. Stage B refreshes status every ten seconds while visible and on focus/visibility/reconnect. Server access is refused on the next request immediately when paused; visible entry points disappear on the next successful status refresh. No instant cross-device realtime broadcast is implemented.

The project operator can also pause through SQL:

```sql
update public.community_settings set community_enabled = false where singleton;
```

**Only after B, C, staffing, support-resource verification and test-project checks:** enabling through the owner RPC, or the same SQL update with `true`, allows member participation. Do not run that enabling step now.

Increment `guidelines_version` when guidelines change. `accept_community_guidelines(is_adult, expected_version)` requires a positive adult confirmation and the current version. The default expected version is 1 for the initial launch; future clients must supply the version they actually showed. Acceptance preserves bans, and stale memberships cannot read or send.

## Database and privacy contract

All eleven new tables have RLS enabled, no client policies, and all direct `PUBLIC`/`anon`/`authenticated` privileges revoked:

- `community_settings`: singleton feature switch, version and limits.
- `community_members`: adult/version acceptance plus current ban flags.
- `community_messages`: custom/preset text, parent, review status and permanent urgent safety hold.
- `community_presets`: 20 owner-reviewed phrases; only exact active matches are instantly approved.
- `community_reports`: one reason code per reporter/message, with review resolution time.
- `community_hidden_for_user`: private hide choices.
- `community_blocklist`: operator-reviewed regex patterns; four disabled local-language TODOs.
- `moderators`: operator-managed role and separate owner flag.
- `moderation_log`: message ID, acting moderator, action and enumerated reason code; no author ID or copied text.
- `community_daily_usage`: operational sending counts/times, no message text or recipient. Used after a post is deleted or membership is recreated, so neither action resets a daily limit.
- `community_bans`: minimal ban record retained after leaving, preventing rejoining from bypassing a ban.

Every auth-user foreign key uses `ON DELETE CASCADE`. A parent-post deletion also deletes replies, reports and hide records attached to it. Audit records may keep a null message reference, an action and a reason code, never a copied body/author ID. Deleting a moderator account removes their audit rows.

`leave_community()` deletes membership, all of the caller's authored posts/encouragements, reports and hide choices. It also removes other people's replies to the caller's deleted posts. Operational sending times and active/permanent ban records remain protected until account deletion or the scheduled stage-C retention cleanup. **Do not claim leaving deletes every piece of operational metadata.** Normal no-contact, journals, moods, stories, reflections and profiles are untouched.

The existing export does not export Community content. The privacy page says so plainly; people should copy any Community words they want to keep before deleting or leaving. Community leave/account deletion cleanup is implemented; there is no new Community export UI. No content is encrypted end to end by this migration. Authorized database operators can access ownership and text. Members and application moderators receive no database-supplied author/user identifiers, handles, profiles or exact member timestamps. Message/preset UUIDs are public resource IDs, not user IDs. Text itself may identify someone; human moderation and fresh-entry-only UI are essential. This is pseudonymous access control, not a guarantee that content cannot identify its writer.

## API contract for the next stages

Every exposed function is SECURITY DEFINER with empty `search_path`, explicit grants and an authenticated caller check. Private `community_*` helpers are not callable by clients. `get_community_status()` and `is_moderator()` are the gating exceptions: signed-in nonmembers can inspect their own eligibility/role; nonmoderators get false from `is_moderator()`. All actual moderator actions require the role. Delete/leave intentionally work even if the switch is off, guidelines are stale or the caller is banned.

| Function | Public result / behavior |
|---|---|
| `get_community_status()` | enabled, guidelines_version, membership state, joined boolean; no user ID |
| `accept_community_guidelines(is_adult, expected_version=1)` | accepted + actual version; ban flags cannot be cleared by acceptance |
| `get_community_presets()` | active preset ID/body only |
| `screen_community_text(value)` | ok / reject / urgent; active membership required |
| `submit_hard_day(body)` | code, message ID only if stored, show_support |
| `send_encouragement(parent_id, body, preset_id=null)` | same result; parent must be someone else's approved hard-day post; preset must be an exact active match |
| `get_next_message_to_support()` | at most one eligible hard-day ID/body/coarse day label; excludes own, hidden, reported and already-answered posts |
| `get_random_encouragement()` | at most one eligible approved standalone message, excluding own/hidden/reported |
| `get_my_messages(page_offset=0, page_limit=50)` | own hard-day posts and approved received replies; at most 100 per page; offset pagination, no identity/time cursor |
| `report_message(message_id, reason)` | generic code; reason is one of the enumerated codes; repeated reports cannot inflate the threshold |
| `hide_message_for_me(message_id)` | generic code; only a message that caller can actually receive/support can be hidden |
| `delete_my_message(message_id)` | generic code, same for unknown/foreign ID; deletes caller-owned content only |
| `leave_community()` | generic left code; the operational exceptions are explained above |
| `is_moderator()` | boolean only |
| `list_moderation_queue(queue_limit=50)` | at most 100 message rows: ID/kind/body/status/time/report count/parent text, no author or moderator ID |
| `review_message(message_id, action, reason_code)` | generic code, approval re-screens against current rules; urgent safety holds cannot be cleared via these RPCs |
| `ban_author_of_message(message_id, duration_days=null, permanent=false, reason_code='other')` | generic code; 1–3650 days or permanent; cannot shorten an existing ban; hides pending and circulating approved messages |
| `set_community_enabled(enabled)` | boolean, owner only |

Coarse member labels are `today`, `this week` (past six days plus today), or `earlier`, using the caller's profile timezone with UTC fallback. There are no engagement counts, author IDs, exact member timestamps or identity lookup functions. Queue report counts are moderator-only operational data.

Reason codes: `contact_details`, `names_someone`, `abusive`, `reconcile_pressure`, `spam`, `other`, `urgent_support`; review additionally accepts `reviewed`. Free-form reasons are not accepted, to keep names/writing out of audit metadata.

The stage-B UI maps codes to kind copy without displaying raw server errors. Important results: `waiting_review`, `sent`, `please_edit`, `preset_mismatch`, `daily_limit`, `message_unavailable`, `not_shared_support`, `cannot_approve`. SQL permission failures use fixed machine codes, never names or row dumps. A daily-limited urgent submission still returns `show_support=true`, but no extra text is stored beyond the cap.

## Moderation and filtering limits

Custom text is always pending or urgent; only exact active presets auto-publish. Screening rejects common contact details and abuse/spam patterns, normalizes whitespace/common substitutions/full-width digits/zero-width characters, and quarantines seeded English self-harm expressions. Urgent classification takes precedence over rejection. These are conservative first-pass rules, with false positives and false negatives; no clinical classification or complete language coverage is promised. No AI moderation, notifications or automatic emergency contact is implemented.

Urgent content never appears to other members. Moderator approval refuses an urgent safety hold even after reject/hide status changes; newly added urgent rules also quarantine a previously queued message when approval is attempted. Stage B opens a warm native dialog for `show_support=true`, with an offline-capable button to the existing Support dialog. Stage C supplies the queue, statistics, shortcuts, owner confirmation, retention function/scheduling instructions, privacy text and a proposed urgent procedure. The owner must still staff and confirm that procedure and install/monitor the scheduler. Do not publish urgent items or contact an author by attempting to reveal their identity through the database.

Daily limits serialize through the membership row lock; sending times are counted in the current profile-timezone day even after content deletion, leave/rejoin or timezone changes. Unique reports and target-row locks prevent duplicate/concurrent reports missing the hide threshold. Reports are marked resolved on a moderator review. Real concurrent PostgREST testing is still required. The stage-C cleanup removes sending timestamps older than 48 hours and expired non-permanent bans, as well as expired rejected messages, audit records and resolved reports. It runs automatically only after the operator schedules it. No live job was installed by this task.

## Stage B: member UI and review checklist

Routes and navigation:

- `/community` is signed-in/onboarded only. There are four home choices: Share how I’m feeling today, Encourage someone, Receive a word of encouragement, and My messages.
- Today has a quiet Community card, and the desktop sidebar/mobile You dialog has a Community link. There is no added bottom tab. Entry points fail closed when disabled, status is unverified, or fetching status fails. Direct routes show a calm unavailable/paused screen instead.
- The first visit requires two separate checkboxes (18+ and agreement). Guidelines are locally versioned; an unknown server guideline version requires an app update instead of accepting text the app has not shown. A version change forces reacceptance.
- Settings has Leave community for joined accounts, including when the feature is paused or the account is banned. It explains content deletion, unchanged personal writing and minimal safety-record retention. The follow-up status RPC adds `joined` so a left-but-banned person is not incorrectly presented as still enrolled.

The follow-up migration adds `get_next_message_to_support_except(excluded_id)` and `get_random_encouragement_except(excluded_id)`. These exclude the current resource for Skip/Another without writing hide/report/view records. Both use the original member guard and return the same author-free fields. The original stage-A functions remain compatible. There are no new tables, privileges on tables or environment variables.

Typed text is fresh, previewed and counted as Unicode characters (140 after trim); it is never copied from another Closure feature, saved as a draft or logged. Rejected text remains editable. Presets send only after an explicit tap. Requests are bounded, cancellable on unmount, protected from repeat clicks and never automatically retried after a possibly successful write. My messages shows owned hard-day posts and approved replies, with 20-row Previous/Next pagination, no exact times or engagement counts. Received messages can be reported/hidden; only owned posts expose Delete.

The community state is memory-only and keyed to the signed-in account. It is cleared on account changes/unmount. The service returns whitelisted DTO fields, never raw author IDs or timestamps, and there is no direct community-table query in the client. Offline UI retains only currently mounted screen state and disables network actions with an explanation. There is no offline queue, Cache Storage/IndexedDB/localStorage community cache, background send, notification, AI, username/avatar or feed.

`communityContactLine` in `src/data/communityGuidelines.js` is deliberately blank until the owner supplies a contact line. There is no invented appeal address. Community privacy text, moderator tools and retention are implemented in stage C; live operations and operator decisions are still unverified.

### Manual checks, isolated test project only

Keep production OFF. After all three migrations and Community SQL test files pass, use the isolated local Docker database (or a disposable hosted test project) and disposable accounts for these manual checks; do not connect unmoderated real members. An operator may temporarily enable **that test project's** singleton for the exercise, then pause it again. Do not enable production before C is ready.

1. With the switch off, check Today, sidebar and You: no Community entry. Direct `/community` shows paused. Without migrations, other app pages should work and the entry should remain hidden.
2. In the test project, turn the switch on. Open Community, check each consent box independently, accept, and verify exactly four home options. Refresh and verify acceptance persists on the server. Increment the guidelines version to an unknown value: an older client must refuse acceptance and member screens. Restore test configuration afterward.
3. Type a short synthetic post. Check preview/counter, 140-character emoji handling, review notice and pending status in My messages. Blank/overlong posts cannot send. Contact-detail rejection keeps the words for editing. Do not use real private writing in test fixtures.
4. Using SQL-only operator fixtures or the stage-A moderator functions, approve a synthetic hard-day post from a second account. Support it with an explicit preset tap and a custom message. Only the exact preset sends instantly; the custom reply is not visible until approved. Another account must never receive the private reply.
5. Try Reply to someone and A word for anyone. Skip/Another must exclude the current message, return a calm empty state when no alternative exists, and must not create tracking rows. Reporting needs an explicit reason confirmation. Hiding/reporting removes it from that member's future selection; three unique reports hide it globally.
6. Submit an isolated synthetic urgent-language fixture. The warm dialog must appear without saying flagged; its Support action passes no text and works if connectivity is then lost. The urgent post must never be approvable or visible to another member.
7. On My messages, verify only own posts have Delete, the confirmation explains reply deletion, received replies have Report/Hide, and paging has no total/engagement counts. Try cancelling each dialog.
8. Leave through Settings while active, paused, banned and offline. Online cleanup needs confirmation and must not alter journals/moods/story. Offline cleanup must be disabled with a visible reason. Bans and daily limits still apply after rejoining; a left-but-banned account is no longer joined.
9. Pause the test switch during a member session. Server actions must refuse immediately; the UI must remove entries at its next ten-second/focus status refresh. Reconnect/offline failures must not cause automatic sends or reveal raw errors. Switch accounts in the same browser and confirm no previous Community messages remain.
10. Check 320px/375px/desktop widths, keyboard focus, Escape/Cancel dialogs and reduced motion. There is no community animation. Screens were exercised in Happy DOM, not verified on a real phone or browser in this task. Restore the test switch to OFF when done.

Files for B: `src/services/communityService.js`, `src/utils/communityRequests.js`, `src/utils/community.js`, `src/data/communityGuidelines.js`, `src/hooks/useCommunity.js`, `src/hooks/useCommunityTask.js`, `src/components/CommunityProvider.jsx`, `CommunityDialog.jsx`, `CommunityMessageActions.jsx`, `CommunityEntry.jsx`, `CommunityLeaveSettings.jsx`, `src/pages/Community.jsx`, `src/styles/Community.css`; navigation changes in AppLayout, SignedInApp, Today and Onboarding; the member-API migration/SQL checks plus Node service/UI/schema tests.


## Stage C: moderator console

Open `/moderation` directly after signing in with a moderator account. There is no normal navigation link. `is_moderator()` must return true before queue data is requested. Every queue/statistics/review/ban RPC separately enforces the role on the server; ordinary members/anonymous callers cannot use it. `get_moderation_context()` returns only the caller's owner flag, Community switch, entire waiting/urgent counts and oldest waiting timestamp. It never returns an identity. There is no new table or direct client table grant.

The console shows urgent first, then pending, then unresolved reports/never-reviewed hidden items. Statistics are not truncated to the 50-card display limit. Card age is creation age; oldest waiting uses a new unresolved report's time for already-reviewed items. A reviewed hide/approval/rejection closes current reports and leaves the queue unless another report arrives. Reject closes urgent review; urgent Hide intentionally leaves it urgent. The database permanently refuses approval of safety-held content even after its status changes.

Approve, Reject, Hide and Ban all require confirmations; non-approval decisions require an enumerated reason. Ban choices are 7 days, 30 days or permanent. Focus a card and Alt+A / Alt+R opens the corresponding confirmation. Urgent approval is disabled. Shortcuts do not intercept typing, interactive controls or dialogs. New writes are never retried automatically, and an uncertain response asks for refresh before retrying. Only owner accounts see the switch, and only the server owner guard can authorize it. The switch confirmation fixes its intended target at opening so another operator changing state cannot reverse the requested action.

Offline, no queue is fetched or shown and actions are disabled. No moderator content is stored in IndexedDB/localStorage, service-worker caches, logs, notifications or URLs. Data exists in mounted memory until replaced/unmounted; failed verification clears the visible queue. The console refreshes on focus/visibility and every 30 seconds while visible. Removed roles are refused on the next server request. An in-flight request authorized before removal can still finish.

The console includes the urgent procedure summary. The full [MODERATION-GUIDELINES.md](MODERATION-GUIDELINES.md) contains criteria/examples, reason codes, ban guidance, proposed staffing/urgent response targets, anonymous-handling limits and moderator wellbeing. All named staffing/contact placeholders must be supplied by the operator before launch. There is no automatic urgent alert, emergency response or owner escalation delivery.

### Schedule retention (operator step, after isolated testing)

1. Apply A, B and C on a separate empty Supabase project, run all rollback SQL checks, then rehearse the member/moderator flows with disposable accounts. Keep the real project off.
2. In that test project's Dashboard > Integrations > Cron, enable `pg_cron`. Then run the entire `supabase/community-retention-schedule.sql` as SQL Editor owner. It creates/upserts **only** the named Community job, hourly at minute 17, without switching Community on. Supabase documents named-job upsert and monitoring in its [Cron quickstart](https://supabase.com/docs/guides/cron/quickstart) and [installation guide](https://supabase.com/docs/guides/cron/install).
3. Confirm one active `closure-community-retention` job with the intended operator owner. Run `select public.community_retention_cleanup();` manually on the disposable project, then inspect its next scheduled run in the Cron dashboard. The local PGlite tests execute the real cleanup function, but cannot run the Supabase scheduler extension.
4. Monitor job failures and rerun after resolving them. If a job cannot run, do not promise retention to members; pause Community until corrected. The scheduled command contains no message text or user parameters.
5. To inspect job outcomes, run only the following operational query (no member text):

```sql
select d.status,d.start_time,d.end_time
from cron.job_run_details d join cron.job j on j.jobid=d.jobid
where j.jobname='closure-community-retention'
order by d.start_time desc limit 10;
```

Retention is eligible **after** the threshold and occurs on the next successful run (normally within the next hour). It is not an exact deletion deadline. Job-run metadata is managed separately by Supabase, not purged by this Community function.

| Data | Cleanup rule |
|---|---|
| Rejected messages | Delete after 30 days from reviewed_at, creation fallback only if no review date |
| Moderation audit rows | Delete entire row including reason code after 12 calendar months |
| Resolved reports | Delete after 90 days from resolution; unresolved reports remain |
| Rate-limit sending timestamps | Delete after 48 hours |
| Expired temporary bans | Remove when expired; clear matching expired membership timestamp |
| Active/permanent bans | Keep until expiry or account deletion |
| Other Community messages | No automatic expiry; leave/delete/account deletion remain available |

No reason text or author identity is copied to audit records. Removing a parent post also removes its replies/reports/hide choices by cascade. The cleanup does not touch journals, profiles, moods, reflections, no-contact dates or stories. It cannot be called by anon, members or app moderators; only the database operator/function owner or service role can execute it. Never put a service-role key in the browser.

### Stage C manual rehearsal, disposable project only

1. Apply all three Community migrations in order, run all three rollback SQL suites, check the feature remains false. Reapplying A requires B and C again afterward.
2. Add two disposable member accounts, a regular moderator and a separate owner using the SQL examples above. Temporarily enable **only the test project**. Submit fresh synthetic words. Visit `/moderation` as a nonmoderator: no queue request is made; direct calls to each moderator RPC must fail too. Remove a moderator role and verify the next action fails.
3. As moderator, check urgent-first order, full counts with more than 50 fixtures, age/overdue guidance, parent context and unresolved reports. Review pending text; clear a reported item; verify a reviewed hide leaves the queue but not circulation. A single new unresolved report on a previously approved message must resurface it.
4. Try approval/rejection and Alt+A/Alt+R confirmations, Escape/Cancel, all reason codes and 7/30/permanent bans. No identity appears in UI or network DTOs. Urgent items never approve, including after hide/reject changes. Do not ban merely for asking for support.
5. As ordinary moderator, no switch control; direct switch RPC fails. As owner, cancel then confirm Pause. New member requests refuse immediately; visible entry points hide within the existing ten-second/focus refresh. Personal delete/leave and moderator review still work. The switch target must not reverse if a second owner changes it while its confirmation is open.
6. Disconnect, verify no queue is shown and no writes occur; reconnect to reverify. Simulate timeout/failure: no automatic retry, no raw backend error, no false success. Switch accounts and confirm previous moderator data is gone.
7. Enable/test the retention schedule and check its run. Run the synthetic SQL suite for boundary cases, urgent holds, owner-only permissions and deletion preservation. Rehearse the urgent handover with the actual named staff and confirm verified Support resources are available.
8. Check keyboard/screen reader use, 320px/375px/desktop widths, dark/light/reduced motion. There is no new animation. Automated UI tests use Happy DOM; actual browsers, assistive technology and phones still need manual verification. Restore the test switch to OFF.

### What the owner needs to do next

The code is ready for isolated online verification, not a public Community launch. You do not need to replace your existing Supabase project or move real data. Use the isolated local Docker workspace in `supabase/LOCAL-TESTING.md`, or an additional empty hosted project if available, keep keys private and apply the full schema there in documented order. Connect only a local/test build or separate preview to it; do not replace the production Vercel environment values. If another hosted project is unavailable, Docker provides the separate local runtime for the final integration rehearsal; keep Community off until it is tested. The embedded tests and the rest of Closure still work meanwhile.

After the test rehearsal, decide who moderates, confirm staffed coverage/urgent procedure, verify real support resources and local-language rules, supply the contact line and review appropriate terms/privacy. These decisions are not implemented by inventing names, resources or legal promises. Only then reconcile production migrations, schedule cleanup, deploy the frontend yourself and consider a limited launch. No dev server, git push, live migration, feature activation or remote role assignment was done by this task.

Files added for C: `src/pages/Moderation.jsx`, `src/styles/Moderation.css`, `src/services/moderationService.js`, `src/utils/moderation.js`, `src/utils/moderationRequests.js`, `supabase/migrations/20261120_community_moderation.sql`, `supabase/tests/community_moderation.sql`, `supabase/community-retention-schedule.sql`, `tests/moderationRequests.test.js`, `tests/moderationUI.test.js`, and `MODERATION-GUIDELINES.md`. Integration updates: SignedInApp route, privacy copy, community/schema SQL tests, README and setup guides.
