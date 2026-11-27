import { dailyStorySets } from '../data/dailyStories.js'
import { validActivityDate } from './noContactHistory.js'

export function dailyStorySlides({ localDate, encouragement }) {
  const day = validActivityDate(localDate) ? Math.floor(Date.parse(`${localDate}T00:00:00Z`) / 86400000) : 0
  const index = ((day % dailyStorySets.length) + dailyStorySets.length) % dailyStorySets.length
  const slides = dailyStorySets[index]
  return [
    ...slides.slice(0, 2),
    { id: 'words', label: 'Words for today', title: encouragement, text: 'Take what feels useful. You can leave the rest here.', scene: 'landscape' },
    ...slides.slice(2),
  ]
}

export function storySlideIndex(current, movement, count) {
  if (!Number.isInteger(count) || count < 1) return 0
  const index = Number.isInteger(current) ? current : 0
  const step = Number.isInteger(movement) ? movement : 0
  return Math.max(0, Math.min(count - 1, index + step))
}
