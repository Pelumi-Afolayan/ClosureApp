import { withRequestTimeout } from './requestTimeout.js'
import { validateCommunityText } from './community.js'
import { communityReportReasons } from '../data/communityGuidelines.js'

const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
const kinds = ['hard_day', 'encouragement']
const statuses = ['pending', 'approved', 'rejected', 'hidden', 'urgent_review']
const labels = ['today', 'this week', 'earlier']
const codes = ['waiting_review', 'sent', 'please_edit', 'preset_mismatch', 'daily_limit', 'message_unavailable', 'not_shared_support', 'reported', 'hidden', 'deleted', 'left', 'choose_reason']
const permissionKinds = ['community_paused', 'community_account_paused', 'community_guidelines_required', 'community_guidelines_changed', 'community_adult_confirmation_required', 'community_sign_in_required']
function failure(kind = 'unavailable') { const error = new Error('Community request could not be verified.'); error.kind = kind; return error }
function validId(value) { if (!uuid(value)) throw failure(); return value }
function message(row) {
  if (!row || typeof row.body !== 'string' || !row.body.trim() || Array.from(row.body).length > 140 || !labels.includes(row.day_label)) throw failure()
  return { id: validId(row.id), body: row.body, dayLabel: row.day_label }
}
// Explicit DTOs discard any unexpected identity fields. No user ID is ever sent.
export function createCommunityRequests(client) {
  async function request(name, parameters, signal) {
    try {
      return await withRequestTimeout(async abortSignal => {
        let query = parameters === undefined ? client.rpc(name) : client.rpc(name, parameters)
        query = query.abortSignal(abortSignal)
        const { data, error } = await query
        if (error) {
          const kind = permissionKinds.find(value => String(error.message || '').includes(value))
          throw failure(kind || (error.code === 'PGRST202' ? 'unavailable' : 'network'))
        }
        return data
      }, { signal })
    } catch (error) { throw error?.kind ? error : failure('network') }
  }
  function result(data, posting = false, allowed = codes) {
    if (!data || !allowed.includes(data.code) || (posting && typeof data.show_support !== 'boolean')) throw failure()
    if (['waiting_review', 'sent', 'not_shared_support'].includes(data.code) && !uuid(data.id)) throw failure()
    return { code: data.code, ...(data.id ? { id: validId(data.id) } : {}), showSupport: data.show_support === true }
  }
  function text(value) { if (validateCommunityText(value)) throw failure('invalid_text'); return value.trim() }
  async function next(name, exclude, signal) {
    const data = await request(exclude ? `${name}_except` : name, exclude ? { excluded_id: validId(exclude) } : undefined, signal)
    if (!Array.isArray(data) || data.length > 1) throw failure()
    return data.length ? message(data[0]) : null
  }
  return {
    async getStatus(signal) {
      const data = await request('get_community_status', undefined, signal)
      if (!data || typeof data.enabled !== 'boolean' || !Number.isInteger(data.guidelines_version) || data.guidelines_version < 1
        || !['active', 'paused', 'guidelines_required'].includes(data.membership) || typeof data.joined !== 'boolean') throw failure()
      return { enabled: data.enabled, guidelinesVersion: data.guidelines_version, membership: data.membership, joined: data.joined }
    },
    async acceptGuidelines(adult, version, signal) {
      if (adult !== true || !Number.isInteger(version) || version < 1) throw failure('community_adult_confirmation_required')
      const data = await request('accept_community_guidelines', { is_adult: true, expected_version: version }, signal)
      if (data?.accepted !== true || data.guidelines_version !== version) throw failure()
      return { accepted: true, guidelinesVersion: version }
    },
    async getPresets(signal) {
      const data = await request('get_community_presets', undefined, signal)
      if (!Array.isArray(data)) throw failure()
      return data.map(row => { if (typeof row.body !== 'string' || !row.body.trim() || Array.from(row.body).length > 140) throw failure(); return { id: validId(row.id), body: row.body } })
    },
    async submitHardDay(body, signal) { return result(await request('submit_hard_day', { body: text(body) }, signal), true, ['waiting_review', 'not_shared_support', 'please_edit', 'daily_limit']) },
    async sendEncouragement(parentId, body, presetId, signal) {
      return result(await request('send_encouragement', { parent_id: parentId === null ? null : validId(parentId), body: text(body), preset_id: presetId === null ? null : validId(presetId) }, signal), true, ['waiting_review', 'sent', 'not_shared_support', 'please_edit', 'preset_mismatch', 'daily_limit', 'message_unavailable'])
    },
    getNextMessage: (exclude = null, signal) => next('get_next_message_to_support', exclude, signal),
    getRandomEncouragement: (exclude = null, signal) => next('get_random_encouragement', exclude, signal),
    async getMyMessages(offset = 0, signal) {
      if (!Number.isInteger(offset) || offset < 0) throw failure()
      const data = await request('get_my_messages', { page_offset: offset, page_limit: 20 }, signal)
      if (!Array.isArray(data) || data.length > 20) throw failure()
      return data.map(row => {
        if (!kinds.includes(row.kind) || !statuses.includes(row.status) || (row.kind === 'encouragement' && row.status !== 'approved') || (row.parent_id !== null && !uuid(row.parent_id))) throw failure()
        return { ...message(row), kind: row.kind, status: row.status, parentId: row.parent_id }
      })
    },
    async reportMessage(id, reason, signal) {
      if (!communityReportReasons.some(option => option.value === reason)) throw failure()
      return result(await request('report_message', { message_id: validId(id), reason }, signal), false, ['reported', 'choose_reason', 'message_unavailable'])
    },
    async hideMessage(id, signal) { return result(await request('hide_message_for_me', { message_id: validId(id) }, signal), false, ['hidden', 'message_unavailable']) },
    async deleteMessage(id, signal) { return result(await request('delete_my_message', { message_id: validId(id) }, signal), false, ['deleted']) },
    async leave(signal) { return result(await request('leave_community', undefined, signal), false, ['left']) },
  }
}
