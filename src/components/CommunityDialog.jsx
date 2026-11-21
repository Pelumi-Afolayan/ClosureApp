import { usePwa } from '../hooks/usePwa'
import { useEffect, useId, useRef } from 'react'
import Button from './ui/Button'
import Notice from './ui/Notice'

export default function CommunityDialog({ open, title, children, onClose, busy = false, action, actionLabel, error, requiresConnection = true, actionDisabled = false }) {
  const { online } = usePwa()
  const ref = useRef(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
    return () => { if (dialog.open) dialog.close() }
  }, [open])
  return <dialog ref={ref} className="community-dialog" aria-labelledby={`${id}-title`} aria-busy={busy}
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <h2 id={`${id}-title`}>{title}</h2>
    {children}
    {requiresConnection && !online && <p role="status">Reconnect to complete this action.</p>}
    {busy && <p role="status">Please wait while your request is checked.</p>}
    <Notice variant="error">{error}</Notice>
    <div className="community-actions">
      <Button type="button" secondary disabled={busy} onClick={onClose} autoFocus>{action ? 'Cancel' : 'Not now'}</Button>
      {action && <Button type="button" requiresConnection={requiresConnection} disabled={busy || actionDisabled} onClick={action}>{actionLabel}</Button>}
    </div>
  </dialog>
}
