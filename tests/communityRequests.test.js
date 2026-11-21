import test from 'node:test'
import assert from 'node:assert/strict'
import { createCommunityRequests } from '../src/utils/communityRequests.js'
import { communityLength, validateCommunityText, communityGate, communityStatusLabel, communityErrorCopy, communityResultCopy } from '../src/utils/community.js'

const id = '11111111-1111-4111-8111-111111111111'
const other = '22222222-2222-4222-8222-222222222222'
function client(response) {
  const calls = []
  return { calls, service: createCommunityRequests({ rpc(name, params) {
    const call = { name, params }; calls.push(call)
    return { abortSignal(signal) { call.signal = signal; return Promise.resolve(typeof response === 'function' ? response(name, params) : response) } }
  } }) }
}

test('community text counts Unicode characters, validates blanks and never changes the source text', () => {
  assert.equal(communityLength('  🌿🌿  '), 2)
  assert.equal(validateCommunityText('🌿'.repeat(140)), '')
  assert.ok(validateCommunityText('🌿'.repeat(141)))
  for (const value of ['', ' \n\t ', null]) assert.ok(validateCommunityText(value))
})

test('gates require enabled community, current known guidelines, and an unpaused membership', () => {
  assert.equal(communityGate(null), 'unavailable')
  assert.equal(communityGate({ enabled: false, membership: 'active', guidelinesVersion: 1 }), 'paused')
  assert.equal(communityGate({ enabled: true, membership: 'paused', guidelinesVersion: 1 }), 'banned')
  assert.equal(communityGate({ enabled: true, membership: 'active', guidelinesVersion: 99 }), 'update')
  assert.equal(communityGate({ enabled: true, membership: 'guidelines_required', guidelinesVersion: 1 }), 'guidelines')
  assert.equal(communityGate({ enabled: true, membership: 'active', guidelinesVersion: 1 }), 'active')
  for (const status of ['rejected', 'hidden', 'urgent_review']) assert.equal(communityStatusLabel(status), 'Not shared')
  assert.equal(communityStatusLabel('approved'), 'Shared')
})

test('status and acceptance use only the caller credentials and displayed guideline version', async () => {
  const db = client(name => name === 'get_community_status'
    ? { data: { enabled: true, guidelines_version: 1, membership: 'active', joined: true, user_id: other } }
    : { data: { accepted: true, guidelines_version: 1, user_id: other } })
  assert.deepEqual(await db.service.getStatus(), { enabled: true, guidelinesVersion: 1, membership: 'active', joined: true })
  assert.deepEqual(await db.service.acceptGuidelines(true, 1), { accepted: true, guidelinesVersion: 1 })
  assert.deepEqual(db.calls.map(call => [call.name, call.params]), [['get_community_status', undefined], ['accept_community_guidelines', { is_adult: true, expected_version: 1 }]])
  await assert.rejects(db.service.acceptGuidelines(false, 1))
  assert.equal(db.calls.length, 2)
})

test('message/preset DTOs strip all unexpected identity and exact-time fields', async () => {
  const db = client(name => ({ data: name === 'get_community_presets'
    ? [{ id, body: 'One day at a time.', author_id: other }]
    : [{ id, body: 'A few words.', day_label: 'today', kind: 'hard_day', status: 'pending', parent_id: null, author_id: other, reporter_id: other, created_at: '2026-11-18T10:45:01Z' }] }))
  assert.deepEqual(await db.service.getNextMessage(), { id, body: 'A few words.', dayLabel: 'today' })
  assert.deepEqual(await db.service.getRandomEncouragement(id), { id, body: 'A few words.', dayLabel: 'today' })
  assert.deepEqual(await db.service.getPresets(), [{ id, body: 'One day at a time.' }])
  assert.deepEqual(await db.service.getMyMessages(20), [{ id, body: 'A few words.', dayLabel: 'today', kind: 'hard_day', status: 'pending', parentId: null }])
  assert.deepEqual(db.calls[1].params, { excluded_id: id })
  assert.equal(db.calls[1].name, 'get_random_encouragement_except')
  assert.deepEqual(db.calls[3].params, { page_offset: 20, page_limit: 20 })
})

test('posting sends only freshly supplied text, optional preset and parent message IDs', async () => {
  const db = client({ data: { code: 'waiting_review', id, show_support: false, author_id: other } })
  assert.deepEqual(await db.service.submitHardDay('  A fresh thought.  '), { code: 'waiting_review', id, showSupport: false })
  await db.service.sendEncouragement(id, 'A little kindness.', null)
  await db.service.sendEncouragement(null, 'A little kindness.', other)
  assert.deepEqual(db.calls.map(call => call.params), [{ body: 'A fresh thought.' }, { parent_id: id, body: 'A little kindness.', preset_id: null }, { parent_id: null, body: 'A little kindness.', preset_id: other }])
  for (const body of ['', 'x'.repeat(141)]) await assert.rejects(db.service.submitHardDay(body))
  assert.equal(db.calls.length, 3)
})

test('urgent outcomes preserve the Support signal including when a daily cap stores no message', async () => {
  const urgent = client({ data: { code: 'not_shared_support', id, show_support: true } })
  assert.equal((await urgent.service.submitHardDay('Synthetic urgent fixture')).showSupport, true)
  const capped = client({ data: { code: 'daily_limit', show_support: true } })
  assert.deepEqual(await capped.service.sendEncouragement(null, 'Synthetic urgent fixture', null), { code: 'daily_limit', showSupport: true })
})

test('report, hide, delete and leave use RPCs with enumerated reasons and no user ID', async () => {
  const db = client(name => ({ data: { code: ({ report_message: 'reported', hide_message_for_me: 'hidden', delete_my_message: 'deleted', leave_community: 'left' })[name] } }))
  await db.service.reportMessage(id, 'other'); await db.service.hideMessage(id); await db.service.deleteMessage(id); await db.service.leave()
  assert.deepEqual(db.calls.map(call => [call.name, call.params]), [['report_message', { message_id: id, reason: 'other' }], ['hide_message_for_me', { message_id: id }], ['delete_my_message', { message_id: id }], ['leave_community', undefined]])
  await assert.rejects(db.service.reportMessage(id, 'Private free text'))
  await assert.rejects(db.service.deleteMessage('not a uuid'))
  assert.equal(db.calls.length, 4)
})

test('unverified shapes do not become successful sends or visible records', async () => {
  for (const data of [null, { code: 'sent', show_support: false }, { code: 'unexpected', id, show_support: false }]) {
    await assert.rejects(client({ data }).service.submitHardDay('A thought.'))
  }
  await assert.rejects(client({ data: [{ id, body: 'Words', day_label: '2026-11-18T10:45:01Z' }] }).service.getNextMessage())
  await assert.rejects(client({ data: { enabled: true, membership: 'active', guidelines_version: 1 } }).service.getStatus())
})

test('request errors are sanitized; aborts propagate and never retry a send', async () => {
  const db = client({ error: { code: '42501', message: 'community_account_paused private-person@example.com' } })
  await assert.rejects(db.service.submitHardDay('A thought.'), error => error.kind === 'community_account_paused' && !error.message.includes('@'))
  assert.equal(communityErrorCopy({ kind: 'community_account_paused' }), 'Community is paused for your account.')
  assert.ok(!communityResultCopy('please_edit').includes('violated'))
  const controller = new AbortController()
  let calls = 0
  let received
  const stalled = createCommunityRequests({ rpc() { calls++; return { abortSignal(signal) { received = signal; return new Promise(() => {}) } } } })
  const waiting = stalled.submitHardDay('A thought.', controller.signal)
  await new Promise(resolve => setTimeout(resolve, 0)); controller.abort()
  await assert.rejects(waiting)
  assert.equal(received.aborted, true)
  assert.equal(calls, 1)
})
