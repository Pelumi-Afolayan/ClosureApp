import { useId, useState } from 'react'
import { communityReportReasons } from '../data/communityGuidelines'
import { communityService } from '../services/communityService'
import { communityResultCopy } from '../utils/community'
import useCommunityTask from '../hooks/useCommunityTask'
import { useCommunity } from '../hooks/useCommunity'
import CommunityDialog from './CommunityDialog'
import Button from './ui/Button'
import Notice from './ui/Notice'

export default function CommunityMessageActions({ message, onChanged, disabled = false }) {
  const [reportOpen, setReportOpen] = useState(false)
  const [reason, setReason] = useState('other')
  const [notice, setNotice] = useState('')
  const id = useId()
  const task = useCommunityTask()
  const community = useCommunity()
  const blocked = disabled || task.busy || !community.canRequest
  function finish(result) {
    if (['reported', 'hidden', 'message_unavailable'].includes(result.code)) {
      setReportOpen(false)
      onChanged(communityResultCopy(result.code))
    } else setNotice(communityResultCopy(result.code))
  }
  return <>
    <div className="community-actions community-actions--quiet">
      <Button type="button" variant="quiet" requiresConnection disabled={blocked} onClick={() => { task.clearError(); setReportOpen(true) }}>Report</Button>
      <Button type="button" variant="quiet" requiresConnection disabled={blocked} onClick={() => task.run(signal => communityService.hideMessage(message.id, signal), finish)}>Don’t show this again</Button>
    </div>
    {!reportOpen && <Notice variant="error">{task.error}</Notice>}
    <CommunityDialog open={reportOpen} title="Report this message" actionDisabled={!community.canRequest} busy={task.busy} error={task.error}
      onClose={() => setReportOpen(false)} actionLabel="Send report" action={() => task.run(signal => communityService.reportMessage(message.id, reason, signal), finish)}>
      <Notice>{notice}</Notice>
      <p>Choose what concerned you. You don’t need to add any personal details.</p>
      <fieldset className="community-reasons" disabled={task.busy}>
        <legend className="writing-accessible-label">Reason for reporting</legend>
        {communityReportReasons.map(option => <label key={option.value}>
          <input type="radio" name={`${id}-reason`} value={option.value} checked={reason === option.value} onChange={() => setReason(option.value)} />
          {option.label}
        </label>)}
      </fieldset>
    </CommunityDialog>
  </>
}
