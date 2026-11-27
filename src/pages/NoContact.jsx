import { useEffect } from 'react'
import { Link, useOutletContext } from 'react-router'
import { Pause } from 'lucide-react'
import { useUrgeSession } from '../hooks/useUrgeSession'
import SupportButton from '../components/SupportButton'
import Reflections from '../components/Reflections'
import PageHeader from '../components/PageHeader'
import PageShell from '../components/PageShell'
import Card from '../components/ui/Card'
import StreakDetails from '../components/StreakDetails'
import { useActivity } from '../hooks/useActivity'
import '../styles/NoContact.css'
import '../styles/UrgeFlow.css'
import '../styles/TodayDashboard.css'

export default function NoContact({ user, profile }) {
  const { openSupport } = useOutletContext()
  const { noContact, timezone } = useActivity()
  const { session, state } = useUrgeSession()

  useEffect(() => { session.load() }, [session])

  return (
    <PageShell width="narrow" className="no-contact-page">
      <PageHeader
        title="No contact"
        subtitle="A little space to come back to yourself. Confirm a day if you choose."
      />
      <Card className="no-contact-urge-entry">
        <h2>A little space before you decide</h2>
        <p>You can pause here, come back to your reasons, or put your words somewhere private.</p>
        <Link to="/no-contact/urge" className="button button--primary">
          <Pause size={20} aria-hidden="true" />
          I feel the urge to text
        </Link>
      </Card>
      <Card className="no-contact-progress">
        <StreakDetails tracker={noContact} kind="noContact" timezone={timezone} showCelebrations={profile?.show_celebrations} />
      </Card>
      <Reflections key={user.id} userId={user.id} reasonsOnly source={state.reflections} onRetry={session.load} />
      <details className="no-contact-slip">
        <summary>If you slipped</summary>
        <div className="no-contact-slip-content">
          <p>If you reached out, it happens. Nothing is lost. Tomorrow is a fresh day. You can take a moment here without changing any of your recorded days.</p>
          <div className="no-contact-slip-actions">
            <SupportButton onClick={openSupport} />
            <Link to="/no-contact/urge">Take a pause before reaching out</Link>
          </div>
        </div>
      </details>
      <details className="no-contact-guidance">
        <summary>How this works</summary>
        <p>
          Each confirmed date counts once toward your total. Your confirmed days stay recorded when you take time away.
          An unconfirmed date does not add to the total; it doesn’t tell us whether contact happened.
          Welcome back whenever you return. You can confirm past days whenever you choose.
        </p>
        <p>This tracker follows your confirmations. It does not read your messages or monitor contact.</p>
      </details>
    </PageShell>
  )
}
