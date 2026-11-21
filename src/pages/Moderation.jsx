import { useCallback, useEffect, useRef, useState } from 'react'
import PageHeader from '../components/PageHeader'
import PageShell from '../components/PageShell'
import Button from '../components/ui/Button'
import Notice from '../components/ui/Notice'
import CommunityDialog from '../components/CommunityDialog'
import { usePwa } from '../hooks/usePwa'
import { useCommunity } from '../hooks/useCommunity'
import { moderationService } from '../services/moderationService'
import { moderationAge, moderationOverdue, moderationReasons, moderationResult, moderationShortcut } from '../utils/moderation'
import '../styles/Community.css'
import '../styles/Moderation.css'

export default function Moderation() {
  const { online } = usePwa()
  const community = useCommunity()
  const [state, setState] = useState({ loading: true, allowed: false, context: null, queue: [], error: '' })
  const [dialog, setDialog] = useState(null)
  const [reason, setReason] = useState('')
  const [duration, setDuration] = useState(7)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const mounted = useRef(false)
  const pending = useRef(false)
  const request = useRef(null)
  const revision = useRef(0)
  const heading = useRef(null)
  const load = useCallback(async () => {
    if (!mounted.current || !online || pending.current) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const current = ++revision.current
    try {
      // No queue request is made until this server role check succeeds.
      const allowed = await moderationService.isModerator(controller.signal)
      if (!mounted.current || current !== revision.current) return
      if (!allowed) { setState({ loading: false, allowed: false, context: null, queue: [], error: '' }); setDialog(null); return }
      const [context, queue] = await Promise.all([moderationService.getContext(controller.signal), moderationService.getQueue(controller.signal)])
      if (mounted.current && current === revision.current) setState({ loading: false, allowed: true, context, queue, error: '' })
    } catch {
      // Fail closed: do not leave private queue text visible after a role/network failure.
      if (mounted.current && current === revision.current) {
        setState({ loading: false, allowed: false, context: null, queue: [], error: 'The moderator session could not be verified. Check your connection, then refresh.' })
        setDialog(null)
      }
    }
  }, [online])
  const cancelRequest = useCallback(() => { revision.current++; request.current?.abort() }, [])
  useEffect(() => {
    mounted.current = true
    queueMicrotask(() => { if (mounted.current) load() })
    const resume = () => { if (document.visibilityState !== 'hidden') load() }
    const poll = window.setInterval(resume, 30000)
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    return () => { mounted.current = false; cancelRequest(); window.clearInterval(poll); window.removeEventListener('focus', resume); document.removeEventListener('visibilitychange', resume) }
  }, [load, cancelRequest])
  function open(action, item = null) {
    if (!online || pending.current || !state.allowed) return
    setReason(''); setDuration(7); setActionError(''); setDialog({ action, item, enabled: action === 'switch' ? !state.context.enabled : null })
  }
  async function commit() {
    if (!dialog || pending.current || !online || !state.allowed) return
    if (['reject','hide','ban'].includes(dialog.action) && !reason) return
    pending.current = true
    setBusy(true); setActionError(''); setNotice('')
    request.current?.abort(); revision.current++
    const controller = new AbortController(); request.current = controller
    try {
      let result
      if (dialog.action === 'switch') result = await moderationService.setEnabled(dialog.enabled, controller.signal)
      else if (dialog.action === 'ban') result = await moderationService.ban(dialog.item.id, duration, reason, controller.signal)
      else result = await moderationService.review(dialog.item.id, dialog.action, reason, controller.signal)
      if (!mounted.current) return
      setNotice(dialog.action === 'switch' ? `Community is ${result ? 'on' : 'paused'}.` : moderationResult(result.code))
      setDialog(null)
      if (dialog.action === 'switch') community?.refresh()
      heading.current?.focus()
    } catch (error) {
      if (mounted.current) {
        setActionError('The change could not be confirmed. It may have reached the server. Close this dialog and refresh before trying again.')
        if (error.kind === 'forbidden') { setDialog(null); setState({ loading: false, allowed: false, context: null, queue: [], error: 'Your moderator access could not be verified. Refresh to check it again.' }) }
      }
      return
    } finally { pending.current = false; if (mounted.current) setBusy(false) }
    await load()
  }
  const context = state.context
  const urgent = dialog?.item?.status === 'urgent_review'
  const needsReason = dialog && ['reject','hide','ban'].includes(dialog.action)
  return <PageShell width="wide" className="community-page moderation-page">
    <PageHeader title="Community moderation" subtitle="Review with care. Writers’ identities are never shown here." />
    <h2 ref={heading} tabIndex={-1} className="moderation-focus">Review queue</h2>
    {!online && <Notice>Reconnect to verify moderator access and review messages. Nothing is sent offline.</Notice>}
    {state.loading && online && <p role="status">Checking moderator access…</p>}
    <Notice variant="error">{state.error}</Notice>
    {!state.loading && !state.allowed && !state.error && online && <p>This space is available to Community moderators.</p>}
    <Button secondary requiresConnection disabled={busy} onClick={load}>Refresh queue</Button>
    <Notice>{notice}</Notice>
    {online && state.allowed && context && <>
      <div className="moderation-summary" aria-label="Queue summary">
        <p><strong>{context.waiting}</strong> items waiting</p>
        <p>Oldest waiting: {moderationAge(context.oldestAt)}</p>
        <p>{context.urgent} urgent · Community {context.enabled ? 'on' : 'paused'}</p>
      </div>
      {moderationOverdue(context.oldestAt) && <Notice>The oldest item has waited more than 24 hours. Please ask the owner to pause Community until there is time to review it.</Notice>}
      {context.isOwner && <Button secondary requiresConnection disabled={busy} onClick={() => open('switch')}>{context.enabled ? 'Pause Community' : 'Turn Community on'}</Button>}
      <details className="community-panel moderation-procedure" id="urgent-procedure">
        <summary>Urgent procedure — read before reviewing</summary>
        <p>Urgent messages stay unshared and cannot be approved. The writer was offered Support when sending. This is not a crisis-response service.</p>
        <p>Notify the designated project owner immediately through your agreed private channel, using only “Urgent queue needs review”. Do not copy the message or attempt to identify or contact its writer.</p>
        <p>The proposed operating target is owner acknowledgement within 1 hour during staffed hours. If coverage or acknowledgement is unavailable, the owner should pause Community. This target must be agreed and staffed before launch; it is not an automated alert or a promise to members.</p>
        <p>Follow MODERATION-GUIDELINES.md. Reject with “Urgent support” after review to close the item without publishing. Take breaks and hand over if the content feels heavy.</p>
      </details>
      <p className="community-muted">Showing up to 50 items, urgent first. Review or refresh to see the next items. Focus a card and use Alt+A to open approval or Alt+R to open rejection; both require confirmation.</p>
      <div className="community-message-list">
        {state.queue.map(item => <article key={item.id} tabIndex={0} className="community-message moderation-card"
          aria-label={`${item.status === 'urgent_review' ? 'Urgent review' : item.status === 'pending' ? 'Pending review' : 'Reported or hidden'} message`}
          onKeyDown={event => { const action = moderationShortcut(event); if (action) { event.preventDefault(); if (!(action === 'approve' && item.status === 'urgent_review')) open(action, item) } }}>
          <div className="community-actions"><strong>{item.status === 'urgent_review' ? 'Urgent — never publish' : item.status === 'pending' ? 'Pending' : 'Reported / hidden'}</strong><span>{moderationAge(item.createdAt)} old · {item.reportCount} unresolved reports · {item.kind === 'hard_day' ? 'Hard day' : 'Encouragement'}</span></div>
          {item.status === 'urgent_review' && <a href="#urgent-procedure" onClick={() => { const section = document.getElementById('urgent-procedure'); if (section) section.open = true }}>Read the urgent procedure</a>}
          {item.parentText && <div className="moderation-parent"><p>Parent message for context</p><blockquote>{item.parentText}</blockquote></div>}
          <blockquote>{item.body}</blockquote>
          <div className="community-actions">
            <Button secondary requiresConnection disabled={busy || item.status === 'urgent_review'} onClick={() => open('approve', item)}>Approve</Button>
            <Button secondary requiresConnection disabled={busy} onClick={() => open('reject', item)}>Reject</Button>
            <Button secondary requiresConnection disabled={busy} onClick={() => open('hide', item)}>Hide</Button>
            <Button secondary requiresConnection disabled={busy} onClick={() => open('ban', item)}>Ban author</Button>
          </div>
        </article>)}
      </div>
      {!state.queue.length && <p role="status">There are no messages waiting for review.</p>}
    </>}
    <CommunityDialog open={!!dialog && online && state.allowed} title={dialog?.action === 'switch' ? (dialog?.enabled ? 'Turn Community on?' : 'Pause Community?') : dialog?.action === 'ban' ? 'Pause this author’s Community access?' : `${dialog?.action === 'approve' ? 'Approve' : dialog?.action === 'reject' ? 'Reject' : 'Hide'} this message?`}
      onClose={() => { if (!busy) { setDialog(null); setActionError('') } }} busy={busy} action={commit}
      actionLabel={dialog?.action === 'switch' ? (dialog?.enabled ? 'Turn Community on' : 'Pause Community') : dialog?.action === 'ban' ? 'Confirm ban' : 'Confirm review'}
      actionDisabled={!online || (needsReason && !reason)} error={actionError}>
      {dialog?.action === 'switch' ? <p>{!dialog?.enabled ? 'New member requests will stop as soon as the server saves this change. Open member screens and links hide at their next status refresh (up to 10 seconds while visible, or on focus). Moderator tools and leaving remain available.' : 'Only enable after all launch checks, verified resources, moderation coverage and the urgent procedure are in place. This makes Community available to members.'}</p> : <>
        <p>{dialog?.action === 'approve' ? 'Check for names, contact details, abuse and pressure before making these words visible.' : urgent ? 'This message must stay unshared. Review the urgent procedure before closing it.' : 'The writer’s identity will not be shown.'}</p>
        {dialog?.item && <blockquote className="moderation-confirm-text">{dialog.item.body}</blockquote>}
        {needsReason && <fieldset className="community-reasons"><legend>Reason code</legend>{moderationReasons.map(([code, label]) => <label key={code}><input type="radio" name="moderation-reason" value={code} checked={reason === code} disabled={busy} onChange={() => setReason(code)} />{label}</label>)}</fieldset>}
        {dialog?.action === 'ban' && <fieldset className="community-reasons"><legend>Duration</legend>{[7,30,'permanent'].map(value => <label key={value}><input type="radio" name="moderation-duration" checked={duration === value} disabled={busy} onChange={() => setDuration(value)} />{value === 'permanent' ? 'Permanent' : `${value} days`}</label>)}</fieldset>}
      </>}
    </CommunityDialog>
  </PageShell>
}
