import { communityGuidelines } from '../data/communityGuidelines.js'

export const communityLength = text => Array.from(text.trim()).length
export function validateCommunityText(text) {
  if (typeof text !== 'string' || communityLength(text) < 1) return 'Write a few words, or choose Cancel.'
  if (communityLength(text) > 140) return 'Keep your message to 140 characters or fewer.'
  return ''
}
export function communityGate(status) {
  if (!status) return 'unavailable'
  if (!status.enabled) return 'paused'
  if (status.membership === 'paused') return 'banned'
  if (!Object.hasOwn(communityGuidelines, status.guidelinesVersion)) return 'update'
  return status.membership === 'active' ? 'active' : 'guidelines'
}
export function communityStatusLabel(status) {
  return ({ pending: 'Waiting for a review', approved: 'Shared', rejected: 'Not shared', hidden: 'Not shared', urgent_review: 'Not shared' })[status] || 'Not shared'
}
export function communityErrorCopy(error, writing = false) {
  return ({
    community_paused: 'Community is paused for now. Your personal space is still here.',
    community_account_paused: 'Community is paused for your account.',
    community_guidelines_required: 'Please read the current community guidelines before continuing.',
    community_guidelines_changed: 'The guidelines have changed. Please read the latest version before joining.',
    community_adult_confirmation_required: 'Community is available to people aged 18 or older.',
    community_sign_in_required: 'Please sign in again to use Community.',
    unavailable: 'Community could not be opened. Please try again a little later.',
  })[error?.kind] || (writing
    ? 'We couldn’t confirm that request. It may have reached Community. You can check My messages for your posts. Sent encouragements aren’t listed there, so please wait before retrying a send.'
    : 'We couldn’t load Community. Please check your connection and try again.')
}
export function communityResultCopy(code) {
  return ({
    waiting_review: 'Thank you. Your message is waiting for a review before it can be shared.',
    sent: 'Your encouragement has been sent. Thank you for offering a little kindness.',
    please_edit: 'Please leave out contact details, hurtful language and advertising. You can edit your words and try again.',
    preset_mismatch: 'That phrase is no longer available. Please choose another.',
    daily_limit: 'You’ve reached today’s sending limit. There’s no need to do more; you can return another day.',
    message_unavailable: 'That message is no longer available. You can try another.',
    reported: 'Thank you for letting us know. That message won’t be shown to you again.',
    hidden: 'That message won’t be shown to you again.',
    deleted: 'Your message has been deleted.',
    left: 'You’ve left Community. Your personal space is still here.',
    choose_reason: 'Please choose a reason for the report.',
  })[code] || 'We couldn’t confirm that action. Please refresh before trying again.'
}
