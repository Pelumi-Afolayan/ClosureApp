# Community moderation operating guide

**Not a launch authorization.** This procedure needs named people, agreed coverage and a completed rehearsal. Community remains off. The targets below are proposed operating requirements, not an existing staffed service or a promise to members.

## Fill in before launch

| Responsibility | Owner must supply |
|---|---|
| Project owner / accountable lead | TODO: name and private working contact |
| Primary moderators | TODO: names, staffed hours and timezone |
| Backup moderator and owner deputy | TODO: names, handover channel |
| Urgent internal channel | TODO: private channel reachable during coverage |
| Owner acknowledgement target | Proposed: within 1 hour during staffed hours; confirm feasibility |
| Queue checks | Proposed: at start/end of coverage and at least every 2 hours while enabled |
| Outside staffed hours / absence | Pause Community until coverage resumes |
| Support resource verification | TODO: verify Nigeria and every launch country in supportResources.js |
| Member contact / appeal line | TODO: supply communityContactLine; never invent one |

If you cannot staff these checks, keep Community off. A queue older than 24 hours is already overdue: the console recommends pausing. Do not wait for that banner if you know coverage is unavailable. No automatic moderator alert, escalation delivery, overdue auto-pause or emergency dispatch exists.

## What moderators can see

Go directly to `/moderation` while signed in with an operator-assigned moderator account. There is no ordinary navigation link. Role checks happen on every server call, including when Community is paused. The client role check alone is not authorization.

The queue shows fresh Community text, parent-message context, unresolved report count and message age. It never returns an author/user identifier, profile, email, reporter identity or identity lookup. A message UUID is a resource identifier, not an author identifier. A writer might nevertheless put identifying information in their words: reject it. The service operator can technically access the database and identities; moderators must not seek that access to identify someone.

No journal, letter, mood, story or reflection data is available through these tools. Do not copy text into chat, screenshots, logs, AI tools, personal notes or notifications. Internal escalation uses only a generic “Urgent queue needs review”. Review in the protected console, not in an external document.

## Review in order

Urgent items appear first, then pending, then reported/hidden items, oldest message first within each group. Up to 50 cards are shown; the summary counts the whole queue. After reviews, the next cards fill the page. Refresh when working alongside another moderator. Polling runs every 30 seconds while visible; refresh/focus verifies your role again. Failed verification clears queue text. There is no saved offline queue or auto-retry for writes.

The summary's oldest waiting time uses submission time for new pending/urgent or never-reviewed hidden items; for a previously reviewed message with new reports it uses the oldest unresolved report time. Card age is message creation age. A reviewed hide leaves the queue unless new reports arrive; it remains hidden. Reject closes an urgent item. Hiding an urgent item deliberately keeps it in urgent review, so it cannot be quietly dismissed or later approved.

Focus a card with Tab. Alt+A opens approval and Alt+R opens rejection; both still require explicit confirmation. Shortcuts do not run inside text fields, links, buttons or dialogs. Review without shortcuts if your keyboard/browser reserves them.

## Approve / reject examples

Only approve text that is kind, general, non-identifying and free of instructions that pressure someone. Custom messages always need a person; exact active presets are the only automatically approved messages. The filter is a first pass with false positives and misses, especially local-language expressions.

| Decision / code | Example / rule |
|---|---|
| Approve (`reviewed`) | “Today feels heavy.” / “There is room for how you feel.” No identity, contact detail, threat or directive. |
| Reject `contact_details` | Phone-like digits, URLs, emails, social handles, messaging-app invitations or contact details split across characters. Do not try to fix and republish text. |
| Reject `names_someone` | Real names, places of work, a specific identifiable person, or details that identify an ex/writer. |
| Reject `abusive` | Insults, threats, harassment, demeaning statements, ex-bashing or harmful instructions. |
| Reject `reconcile_pressure` | “Text them now”, pressure to reunite, guilt, promises about what an ex feels, or unwanted directives about recovery. |
| Reject `spam` | Promotions, scams, repeated solicitation or irrelevant advertising. |
| Reject `other` | Unsafe or unsuitable content that fits no other code. No free-text audit note. |
| Reject `urgent_support` | Follow the urgent procedure first; never publish self-harm/crisis-language items or give clinical advice. |
| Hide | Temporarily remove circulating content while reviewing a concern. Requires a reason. A reviewed hide closes the current reports; the content remains unshared. |

A report is a request to review, not proof of wrongdoing. Three unique reports hide a message automatically. The queue also surfaces one unresolved report even before that threshold. Consider parent context when reviewing a reply. Approving re-screens against current filters and checks current author eligibility. If approval is refused, it stays unshared; do not work around the guard or edit statuses through SQL. Urgent safety holds are permanent for that message, even if its review status changes.

Do not approve an item merely to clear the queue. If unsure, keep it hidden, consult the designated lead in the console and pause if the team cannot keep up.

## Urgent procedure

1. Keep the item unshared. Urgent approval is disabled in the console and refused in the database. The author was offered the Support screen when submitting; capped urgent submissions still offer Support even if no message row was stored.
2. Notify the designated project owner immediately in the agreed private channel with **only** “Urgent queue needs review”. Do not forward message text or identifying details. There is no automatic alert: a human has to notice the queue.
3. The project owner or named deputy acknowledges within the agreed target (proposed 1 hour during staffed hours), reviews within the protected console and checks that Support resources are available and coverage continues. Do not promise to the author that anyone will respond or contact them.
4. Members are anonymous to these tools. Do **not** attempt to deanonymize or contact the writer, search other app data, contact an ex, or promise an emergency response. The existing Support screen offers a generic immediate-danger fallback and only verified resources; Community is not a crisis service.
5. If owner acknowledgement/coverage is unavailable, a moderator asks the deputy/operator to pause; the owner uses the pause switch or the operator SQL fallback. Keep Community paused until coverage and the procedure are restored. Only an owner can flip the switch.
6. After following this process, reject using `urgent_support` to close the item without publishing. Do not ban someone for asking for help. The rejection is eligible for deletion after 30 days. An urgent item left unresolved has no automatic expiry; it must receive review.
7. The owner may record that the generic queue check/handover occurred, but must not copy content or infer identities. There is no new incident-recording feature or automatic escalation in Closure.

Before launch, rehearse this with synthetic text and people actually assigned to the roster. If real external crisis contacts are needed for a user's situation, use verified Support resources rather than improvising numbers. The app cannot identify or dispatch help to an anonymous writer.

## Bans

Use 7 days for clear repeated harmful misuse, 30 days for continuing harassment or serious attempts to evade rules, and permanent only for sustained abuse, scams or threats after lead review. These are operating guidelines, not automated punishments. A reason and confirmation are required. Never ban for sadness, a difficult day, an urgent item by itself, disagreement or slow participation.

“Ban author” identifies the target internally from the message. It returns only a generic success code, never who the person is. It hides the author's circulating approved and pending messages, preserves urgent holds and does not shorten an existing ban. Members see calm paused-account copy. A ban survives leaving/rejoining; account deletion removes it. No client unban/appeal workflow exists. The owner supplies a real contact line before launch; SQL operators alone can manage exceptional access corrections.

## Pause, coverage and safe handover

Owner: open `/moderation`, choose Pause Community, confirm. The server immediately refuses subsequent normal member requests. The local member context refreshes after the toggle; other visible clients remove entry points at their next ten-second/focus status refresh. Already displayed words may remain until that refresh and offline clients cannot receive the change. There is no instant cross-device broadcast. Moderator review and member leave/delete still work while paused.

Use the SQL pause fallback in COMMUNITY-SETUP.md if the UI is unavailable. Tell the next moderator that a queue needs attention without copying its contents. Rotate role access through operator SQL and verify removed roles cannot make any new requests. Be aware that a request already authorized before revocation may finish; do not share accounts.

## Retention and moderator wellbeing

Run the hourly cleanup schedule in COMMUNITY-SETUP.md and monitor it. Rejected messages: after 30 days from review (creation fallback for old fixtures). Resolved reports: after 90 days from resolution. Moderation audit rows, including reasons: after 12 calendar months. Sending-limit records: after 48 hours. Expired non-permanent bans are removed; permanent/active bans stay until expiry or account deletion. Approved/pending/hidden/urgent content and unresolved reports otherwise have no automatic expiry; users can leave/delete. Parent deletion cascades to replies/reports/hides. Provider backups/logs are separate, with no retention promise in this code.

The cleanup is a database job, not a guarantee if the operator has not scheduled it or if it fails. It does not clear unreviewed urgent items to make statistics look better.

Take short shifts and regular breaks. Reading difficult words can affect you. Ask for a handover rather than pushing through, and use Support or a trusted person yourself when needed. The team must be able to pause without blame.
