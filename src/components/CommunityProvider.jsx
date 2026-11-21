import { useCallback, useEffect, useRef, useState } from 'react'
import { CommunityContext } from '../hooks/useCommunity'
import { usePwa } from '../hooks/usePwa'
import { communityService } from '../services/communityService'

export default function CommunityProvider({ children }) {
  const { online } = usePwa()
  const [state, setState] = useState({ status: null, error: null, loading: true })
  const mounted = useRef(false)
  const controller = useRef(null)
  const version = useRef(0)
  const refresh = useCallback(async () => {
    if (!online || !mounted.current) return
    controller.current?.abort()
    const current = ++version.current
    const request = new AbortController()
    controller.current = request
    try {
      const status = await communityService.getStatus(request.signal)
      if (mounted.current && current === version.current) setState({ status, loading: false, error: null })
    } catch (error) {
      if (mounted.current && current === version.current) setState(previous => ({ ...previous, loading: false, error }))
    }
  }, [online])
  useEffect(() => {
    mounted.current = true
    queueMicrotask(() => { if (mounted.current) refresh() })
    const poll = window.setInterval(() => { if (document.visibilityState !== 'hidden') refresh() }, 10000)
    const resume = () => { if (document.visibilityState !== 'hidden') refresh() }
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      mounted.current = false
      version.current += 1
      controller.current?.abort()
      window.clearInterval(poll)
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [refresh])
  function updateMembership(membership, joined) {
    version.current += 1
    controller.current?.abort()
    setState(previous => ({ ...previous, error: null, status: previous.status ? { ...previous.status, membership, joined } : null }))
  }
  return <CommunityContext.Provider value={{ ...state, online, refresh,
    visible: state.status?.enabled === true && !state.error,
    canRequest: online && !state.error,
    accepted: () => updateMembership('active', true),
    left: () => updateMembership(state.status?.membership === 'paused' ? 'paused' : 'guidelines_required', false),
  }}>{children}</CommunityContext.Provider>
}
