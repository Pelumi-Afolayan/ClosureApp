export const moderationReasons = [
  ['contact_details', 'Contact details'], ['names_someone', 'Names someone'],
  ['abusive', 'Abusive'], ['reconcile_pressure', 'Advice or pressure to reconcile'],
  ['spam', 'Spam'], ['other', 'Other'], ['urgent_support', 'Urgent support'],
]
export function moderationAge(value, now = Date.now()) {
  if (!value) return 'None waiting'
  const minutes = Math.max(0, Math.floor((now - Date.parse(value)) / 60000))
  if (!Number.isFinite(minutes)) return 'Age unavailable'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return hours < 48 ? `${hours} hours` : `${Math.floor(hours / 24)} days`
}
export function moderationOverdue(value, now = Date.now()) {
  return !!value && Number.isFinite(Date.parse(value)) && now - Date.parse(value) > 86400000
}
// Only explicit Alt+A / Alt+R on a focused card; never intercept typing or a dialog.
export function moderationShortcut(event) {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat || event.isComposing) return null
  if (event.target?.closest?.('input,textarea,select,button,a,[contenteditable="true"],dialog')) return null
  return ({ a: 'approve', r: 'reject' })[event.key?.toLowerCase()] || null
}
export function moderationResult(code) {
  return ({ reviewed: 'Review saved.', author_paused: 'The author’s Community access is paused.',
    cannot_approve: 'This message cannot be approved. It stays unshared. Check the urgent procedure if needed.',
    message_unavailable: 'This message is no longer available. The queue has been refreshed.',
  })[code] || 'The change could not be confirmed. Refresh before trying again.'
}
