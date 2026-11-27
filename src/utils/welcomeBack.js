import { hasVisitGap, missingNoContactDates, normalizeConfirmationDates } from './noContactHistory.js'

export function welcomeBackDays(visitDates, confirmedDates, today) {
  if (!hasVisitGap(visitDates, today)) return []
  // Leave one space in the 366-date request for an optional confirmation today.
  return missingNoContactDates(confirmedDates, today).slice(0, 365)
}

export function chosenWelcomeBackDates({ missingDates, today, includeMissing, includeToday, confirmedDates }) {
  const chosen = [...(includeMissing ? missingDates : []), ...(includeToday ? [today] : [])]
  if (!chosen.length) return []
  const recorded = new Set(confirmedDates)
  return normalizeConfirmationDates(chosen, today).filter(date => !recorded.has(date))
}
