import test from 'node:test'
import assert from 'node:assert/strict'
import { createModerationRequests } from '../src/utils/moderationRequests.js'
import { moderationAge, moderationOverdue, moderationShortcut, moderationResult } from '../src/utils/moderation.js'
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const identity = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
function client(response) {
  const calls = []
  return { calls, service: createModerationRequests({ rpc(name, parameters) {
    calls.push({ name, parameters })
    return { abortSignal: signal => { assert.ok(signal); return Promise.resolve(typeof response === 'function' ? response(name) : response) } }
  } }) }
}
test('queue age uses timestamps and recommends pausing only beyond 24 hours', () => {
  const now = Date.parse('2026-11-18T12:00:00Z')
  assert.equal(moderationAge(null, now), 'None waiting')
  assert.equal(moderationAge('2026-11-18T12:05:00Z', now), '0 min')
  assert.equal(moderationAge('2026-11-18T11:40:00Z', now), '20 min')
  assert.equal(moderationAge('2026-11-17T10:00:00Z', now), '26 hours')
  assert.equal(moderationAge('2026-11-15T12:00:00Z', now), '3 days')
  assert.equal(moderationOverdue('2026-11-17T12:00:00Z', now), false)
  assert.equal(moderationOverdue('2026-11-17T11:59:59Z', now), true)
  assert.equal(moderationOverdue('invalid', now), false)
})
test('shortcuts require explicit Alt and never intercept typing, repetition, links or dialogs', () => {
  const event = { key: 'a', altKey: true, target: { closest: () => null } }
  assert.equal(moderationShortcut(event), 'approve')
  assert.equal(moderationShortcut({ ...event, key: 'R' }), 'reject')
  for (const update of [{ altKey: false }, { repeat: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true }, { target: { closest: () => ({}) } }]) assert.equal(moderationShortcut({ ...event, ...update }), null)
  assert.match(moderationResult('cannot_approve'), /stays unshared/)
})
test('role and full statistics whitelist fields; no identities or raw response escapes', async () => {
  const db = client(name => ({ data: name === 'is_moderator' ? true : { is_owner: true, enabled: false, waiting: 200, urgent: 2, oldest_at: '2026-11-16T10:00:00Z', author_id: identity } }))
  assert.equal(await db.service.isModerator(), true)
  assert.deepEqual(await db.service.getContext(), { isOwner: true, enabled: false, waiting: 200, urgent: 2, oldestAt: '2026-11-16T10:00:00Z' })
  assert.equal(db.calls[0].parameters, undefined)
  await assert.rejects(client({ data: { is_owner: true, enabled: true, waiting: 2, urgent: 3, oldest_at: null } }).service.getContext())
  await assert.rejects(client({ data: 'true' }).service.isModerator())
})
test('moderation queue includes only safe text/context and operational data, never identity fields', async () => {
  const row = { id, kind: 'hard_day', body: 'Synthetic words.', status: 'pending', created_at: '2026-11-18T10:00:00Z', report_count: 1, parent_text: null, author_id: identity, reporter_id: identity, email: 'not-returned' }
  const db = client({ data: [row] })
  assert.deepEqual(await db.service.getQueue(), [{ id, kind: 'hard_day', body: row.body, status: 'pending', createdAt: row.created_at, reportCount: 1, parentText: null }])
  assert.deepEqual(db.calls[0], { name: 'list_moderation_queue', parameters: { queue_limit: 50 } })
  for (const update of [{ report_count: -1 }, { body: '' }, { created_at: 'invalid' }, { id: 'bad' }]) await assert.rejects(client({ data: [{ ...row, ...update }] }).service.getQueue())
})
test('review/ban/switch transmit resource IDs and reason codes only, with exact duration choices', async () => {
  const db = client(name => ({ data: name === 'set_community_enabled' ? false : { code: name === 'ban_author_of_message' ? 'author_paused' : 'reviewed', author_id: identity } }))
  assert.deepEqual(await db.service.review(id, 'approve', null), { code: 'reviewed' })
  assert.deepEqual(db.calls[0].parameters, { message_id: id, action: 'approve', reason_code: 'reviewed' })
  await db.service.review(id, 'reject', 'names_someone')
  await db.service.ban(id, 7, 'spam'); await db.service.ban(id, 30, 'other'); await db.service.ban(id, 'permanent', 'abusive')
  assert.deepEqual(db.calls[4].parameters, { message_id: id, duration_days: null, permanent: true, reason_code: 'abusive' })
  assert.equal(await db.service.setEnabled(false), false)
  const before = db.calls.length
  await assert.rejects(db.service.ban(id, 1, 'other'))
  await assert.rejects(db.service.review(id, 'reject', 'freeform text'))
  await assert.rejects(db.service.review(id, 'edit', 'other'))
  await assert.rejects(db.service.setEnabled('false'))
  assert.equal(db.calls.length, before)
})
test('errors are sanitized and requests never retry uncertain writes', async () => {
  const db = client({ error: { code: '42501', message: 'SENSITIVE BACKEND FIXTURE' } })
  await assert.rejects(db.service.review(id, 'hide', 'other'), error => error.kind === 'forbidden' && !JSON.stringify(error).includes('SENSITIVE') && !error.message.includes('SENSITIVE'))
  assert.equal(db.calls.length, 1)
  await assert.rejects(client({ data: { code: 'unexpected', author_id: identity } }).service.ban(id, 7, 'other'))
})
