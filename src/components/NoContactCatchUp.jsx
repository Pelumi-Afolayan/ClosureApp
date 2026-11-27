import { useId } from 'react'
import { Link } from 'react-router'
import { useActivity } from '../hooks/useActivity'
import { missingNoContactDates } from '../utils/noContactHistory'
import Button from './ui/Button'
import '../styles/NoContactHistory.css'

function displayDate(date) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))
}

export default function NoContactCatchUp() {
  const id = useId()
  const { noContact: tracker, catchUpDismissedDay, dismissCatchUpDay } = useActivity()
  const dates = missingNoContactDates(tracker.dates, tracker.today)
  if (tracker.loading || tracker.error || !dates.length || catchUpDismissedDay === tracker.today) return null

  return (
    <section className="welcome-back no-contact-catch-up" aria-labelledby={id}>
      <h2 id={id}>Your confirmed days are still here</h2>
      <p>You have {tracker.current} confirmed no-contact {tracker.current === 1 ? 'day' : 'days'}. Time away from Closure does not remove them.</p>
      <p>Did you keep no contact on {dates.length === 1 ? displayDate(dates[0]) : `${displayDate(dates[0])} to ${displayDate(dates.at(-1))}`}?</p>
      <div className="no-contact-catch-up__actions">
        <Button requiresConnection disabled={tracker.saving} onClick={() => tracker.confirmDates(dates)}>
          {tracker.saving ? 'Confirming…' : `Yes, confirm ${dates.length === 1 ? 'that day' : `those ${dates.length} days`}`}
        </Button>
        <Link to="/no-contact">Choose different dates</Link>
        <button type="button" className="welcome-back__dismiss" disabled={tracker.saving} onClick={() => dismissCatchUpDay(tracker.today)}>Not now</button>
      </div>
      <p className="past-no-contact__hint">Only confirm days you want to record. Nothing is added automatically. Longer gaps can be confirmed in groups of up to 366 days.</p>
    </section>
  )
}
