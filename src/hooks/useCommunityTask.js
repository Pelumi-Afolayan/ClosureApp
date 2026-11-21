import { useEffect, useRef, useState } from 'react'
import { useCommunity } from './useCommunity'
import { communityErrorCopy } from '../utils/community'

export default function useCommunityTask() {
  const community = useCommunity()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef(false)
  const pending = useRef(false)
  const controller = useRef(null)
  useEffect(() => { active.current = true; return () => { active.current = false; controller.current?.abort() } }, [])
  async function run(action, onSuccess, { writing = false, cleanup = false } = {}) {
    if (pending.current || !community.online || (!cleanup && !community.canRequest)) return null
    pending.current = true
    setBusy(true)
    setError('')
    controller.current = new AbortController()
    try {
      const result = await action(controller.current.signal)
      if (!active.current) return null
      await onSuccess?.(result)
      return result
    } catch (failure) {
      if (active.current) {
        setError(communityErrorCopy(failure, writing))
        if (failure.kind?.startsWith('community_')) community.refresh()
      }
      return null
    } finally {
      pending.current = false
      if (active.current) setBusy(false)
    }
  }
  return { run, busy, error, clearError: () => setError('') }
}
