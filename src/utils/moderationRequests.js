import { withRequestTimeout } from './requestTimeout.js'
import { moderationReasons } from './moderation.js'
const validId = value => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
function failure(kind = 'unavailable') { const error = new Error('Moderation request could not be verified.'); error.kind = kind; return error }
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value))
const text = value => typeof value === 'string' && value.trim().length > 0 && Array.from(value).length <= 140
export function createModerationRequests(client) {
  async function request(name, params, signal) {
    try {
      return await withRequestTimeout(async abortSignal => {
        const query = params === undefined ? client.rpc(name) : client.rpc(name, params)
        const { data, error } = await query.abortSignal(abortSignal)
        if (error) throw failure(error.code === '42501' ? 'forbidden' : 'network')
        return data
      }, { signal })
    } catch (error) { throw error?.kind ? error : failure('network') }
  }
  function id(value) { if (!validId(value)) throw failure(); return value }
  function reason(value) { if (!moderationReasons.some(([code]) => code === value)) throw failure(); return value }
  return {
    async isModerator(signal) {
      const data = await request('is_moderator', undefined, signal)
      if (typeof data !== 'boolean') throw failure()
      return data
    },
    async getContext(signal) {
      const data = await request('get_moderation_context', undefined, signal)
      if (!data || typeof data.is_owner !== 'boolean' || typeof data.enabled !== 'boolean'
        || !Number.isSafeInteger(data.waiting) || data.waiting < 0 || !Number.isSafeInteger(data.urgent) || data.urgent < 0 || data.urgent > data.waiting
        || (data.oldest_at !== null && !date(data.oldest_at)) || (data.waiting > 0 && data.oldest_at === null)) throw failure()
      return { isOwner: data.is_owner, enabled: data.enabled, waiting: data.waiting, urgent: data.urgent, oldestAt: data.oldest_at }
    },
    async getQueue(signal) {
      const data = await request('list_moderation_queue', { queue_limit: 50 }, signal)
      if (!Array.isArray(data) || data.length > 50) throw failure()
      return data.map(row => {
        if (!text(row.body) || !['hard_day','encouragement'].includes(row.kind)
          || !['urgent_review','pending','hidden','approved','rejected'].includes(row.status) || !date(row.created_at)
          || !Number.isSafeInteger(row.report_count) || row.report_count < 0 || (row.parent_text !== null && !text(row.parent_text))) throw failure()
        return { id: id(row.id), kind: row.kind, body: row.body, status: row.status, createdAt: row.created_at, reportCount: row.report_count, parentText: row.parent_text }
      })
    },
    async review(messageId, action, reasonCode, signal) {
      if (!['approve','reject','hide'].includes(action)) throw failure()
      const code = action === 'approve' ? 'reviewed' : reason(reasonCode)
      const data = await request('review_message', { message_id: id(messageId), action, reason_code: code }, signal)
      if (!['reviewed','cannot_approve','message_unavailable'].includes(data?.code)) throw failure()
      return { code: data.code }
    },
    async ban(messageId, duration, reasonCode, signal) {
      if (![7,30,'permanent'].includes(duration)) throw failure()
      const data = await request('ban_author_of_message', { message_id: id(messageId), duration_days: duration === 'permanent' ? null : duration, permanent: duration === 'permanent', reason_code: reason(reasonCode) }, signal)
      if (!['author_paused','message_unavailable'].includes(data?.code)) throw failure()
      return { code: data.code }
    },
    async setEnabled(enabled, signal) {
      if (typeof enabled !== 'boolean') throw failure()
      const data = await request('set_community_enabled', { enabled }, signal)
      if (data !== enabled) throw failure()
      return data
    },
  }
}
