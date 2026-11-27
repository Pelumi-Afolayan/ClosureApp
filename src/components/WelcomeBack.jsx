import { useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { useActivity } from '../hooks/useActivity'
import { hasVisitGap, validActivityDate } from '../utils/noContactHistory'
import { chosenWelcomeBackDates, welcomeBackDays } from '../utils/welcomeBack'
import Button from './ui/Button'
import Notice from './ui/Notice'
import '../styles/WelcomeBack.css'

function displayDate(value) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`))
}

export default function WelcomeBack() {
  const { app, noContact, welcomeDismissedDay, dismissWelcomeDay, dismissCatchUpDay } = useActivity()
  const { pathname } = useLocation()
  const dialogRef = useRef(null)
  const busyRef = useRef(false)
  const id = useId()
  const [includeMissing, setIncludeMissing] = useState(false)
  const [includeToday, setIncludeToday] = useState(false)
  const [answer, setAnswer] = useState('')
  const [saved, setSaved] = useState(false)
  const missingDates = welcomeBackDays(app.dates, noContact.dates, app.today)
  const selected = chosenWelcomeBackDates({ missingDates, today: app.today, includeMissing, includeToday, confirmedDates: noContact.dates })
  const blockedRoute = ['/onboarding', '/sign-out', '/no-contact/urge'].includes(pathname)
  const ready = !blockedRoute && !app.loading && !noContact.loading && !app.error && !noContact.error
    && welcomeDismissedDay !== app.today && hasVisitGap(app.dates, app.today)

  useEffect(() => {
    if (!ready) return
    function openWhenReady() {
      if (dialogRef.current?.open || document.visibilityState === 'hidden') return
      // Support, leave-writing and other dialogs take priority. Do not interrupt typing.
      if (document.querySelector('dialog[open]') || document.activeElement?.matches('input, textarea, [contenteditable="true"]')) return
      dialogRef.current?.showModal()
    }
    openWhenReady()
    const interval = window.setInterval(openWhenReady, 500)
    return () => window.clearInterval(interval)
  }, [ready])

  function close() {
    if (busyRef.current || noContact.saving) return
    dismissWelcomeDay(app.today)
    dismissCatchUpDay(app.today)
    dialogRef.current?.close()
  }

  async function save() {
    if (busyRef.current || noContact.saving || !selected.length || noContact.error) return
    busyRef.current = true
    try {
      if (await noContact.confirmDates(selected)) setSaved(true)
    } finally { busyRef.current = false }
  }

  if (!validActivityDate(app.today)) return null

  const yesterday = new Date(`${app.today}T12:00:00Z`)
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  const singleYesterday = missingDates.length === 1 && missingDates[0] === yesterday.toISOString().slice(0, 10)

  return (
    <dialog ref={dialogRef} className="welcome-back-dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-intro`}
      aria-busy={noContact.saving} onCancel={event => { event.preventDefault(); close() }}>
      <p className="welcome-back-eyebrow">A little space to return</p>
      <h2 id={`${id}-title`}>Welcome back</h2>
      <p id={`${id}-intro`}>It’s good to have you here. Life can get busy, or you might need some space. You don’t owe an explanation.</p>
      <p>Your {noContact.current} confirmed no-contact {noContact.current === 1 ? 'day is' : 'days are'} still here.</p>
      {saved ? <Notice variant="success">Your chosen days are saved. Your total is now {noContact.current} confirmed days.</Notice> : (
        <>
          <fieldset className="welcome-back-confirmations" disabled={noContact.loading || noContact.saving || Boolean(noContact.error)}>
            <legend>Would you like to confirm any days?</legend>
            {missingDates.length > 0 && <label>
              <input type="checkbox" checked={includeMissing} onChange={event => setIncludeMissing(event.target.checked)} />
              <span>{singleYesterday ? 'I kept no contact yesterday' : `I kept no contact on these ${missingDates.length === 1 ? 'day' : `${missingDates.length} days`}`}
                <small>{displayDate(missingDates[0])}{missingDates.length > 1 ? ` to ${displayDate(missingDates.at(-1))}` : ''}</small>
              </span>
            </label>}
            {!noContact.recordedToday && <label>
              <input type="checkbox" checked={includeToday} onChange={event => setIncludeToday(event.target.checked)} />
              <span>I kept no contact today<small>{displayDate(app.today)}</small></span>
            </label>}
            {missingDates.length === 0 && noContact.recordedToday && <p>Your recorded days are up to date.</p>}
          </fieldset>
          <p className="welcome-back-small">Only the days you choose will be added. {selected.length > 0 ? `Your total would become ${noContact.current + selected.length} confirmed days.` : 'You can skip this and come back whenever you like.'}</p>
          {missingDates.length === 365 && <p className="welcome-back-small">This shows the first 365 missing days. Longer histories can be added in No contact.</p>}
          <Notice variant="error">{noContact.error}</Notice>
          {noContact.error && <Button type="button" secondary disabled={noContact.loading || noContact.saving} onClick={noContact.retry}>Refresh recorded days</Button>}
          <details className="welcome-back-reason">
            <summary>What kept you away? Only if you’d like to say.</summary>
            <p className="welcome-back-small">This choice stays on this screen. It isn’t saved or sent.</p>
            <div className="welcome-back-reason-choices">
              {['Life got busy', 'I needed some space', 'Something else', 'I’d rather not say'].map(option => (
                <button type="button" key={option} aria-pressed={answer === option} onClick={() => setAnswer(option)}>{option}</button>
              ))}
            </div>
            {answer && <p role="status">That’s okay. You’re welcome here at your own pace.</p>}
          </details>
        </>
      )}
      <div className="welcome-back-actions">
        {!saved && <Button type="button" requiresConnection disabled={!selected.length || noContact.saving || noContact.loading || Boolean(noContact.error)} onClick={save}>
          {noContact.saving ? 'Saving your days…' : 'Save chosen days'}
        </Button>}
        <Button type="button" variant={saved ? 'primary' : 'quiet'} disabled={noContact.saving} onClick={close} autoFocus>
          {saved ? 'Continue to my space' : 'Not now, continue'}
        </Button>
      </div>
    </dialog>
  )
}
