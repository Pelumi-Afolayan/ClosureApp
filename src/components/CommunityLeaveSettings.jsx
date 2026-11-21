import { useState } from 'react'
import Card from './ui/Card'
import Button from './ui/Button'
import Notice from './ui/Notice'
import CommunityDialog from './CommunityDialog'
import { useCommunity } from '../hooks/useCommunity'
import useCommunityTask from '../hooks/useCommunityTask'
import { communityService } from '../services/communityService'
import '../styles/Community.css'

export default function CommunityLeaveSettings() {
  const community = useCommunity()
  const task = useCommunityTask()
  const [open, setOpen] = useState(false)
  const [left, setLeft] = useState(false)
  if (!community?.status?.joined && !left) return null
  return <Card className="community-settings">
    <h2>Community</h2>
    {left ? <Notice variant="success">You’ve left Community. Your personal space is still here.</Notice> : <>
      <p>You can leave Community whenever you choose.</p>
      {!community.online && <p>Reconnect to leave Community and delete its messages.</p>}
      <Button type="button" secondary requiresConnection disabled={task.busy} onClick={() => { task.clearError(); setOpen(true) }}>Leave community</Button>
      <CommunityDialog open={open} title="Leave Community?" busy={task.busy} error={task.error} onClose={() => setOpen(false)} actionLabel="Leave and delete my messages" action={() => task.run(signal => communityService.leave(signal), result => {
        if (result.code === 'left') { community.left(); setOpen(false); setLeft(true) }
      }, { writing: true, cleanup: true })}>
        <p>Your community membership, messages and replies to your posts will be deleted. Your journal, letters, moods and story stay as they are.</p>
        <p>Minimal sending-limit and ban records may remain to keep Community safe. Account deletion removes those too.</p>
      </CommunityDialog>
    </>}
  </Card>
}
