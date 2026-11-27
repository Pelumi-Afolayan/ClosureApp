import WelcomeBack from './WelcomeBack'
import { useState } from 'react'
import { ActivityContext } from '../hooks/useActivity'
import useDailyActivity from '../hooks/useDailyActivity'

export default function ActivityProvider({ userId, timezone, children }) {
  const [catchUpDismissedDay, dismissCatchUpDay] = useState('')
  const [welcomeDismissedDay, dismissWelcomeDay] = useState('')
  const app = useDailyActivity('app', userId, timezone)
  const noContact = useDailyActivity('noContact', userId, timezone)

  return (
    <ActivityContext.Provider value={{ app, noContact, timezone, welcomeDismissedDay, dismissWelcomeDay, catchUpDismissedDay, dismissCatchUpDay }}>
      {children}
      <WelcomeBack key={app.today} />
    </ActivityContext.Provider>
  )
}
