import test from 'node:test'
import assert from 'node:assert/strict'
import { confirmationDaysEndingOn } from '../src/utils/noContactHistory.js'
import { chosenWelcomeBackDates, welcomeBackDays } from '../src/utils/welcomeBack.js'
import { dailyStorySlides, storySlideIndex } from '../src/utils/dailyStories.js'

const today = '2026-11-27'
const history = confirmationDaysEndingOn(30, '2026-11-25', today)
const visits = ['2026-11-25', today]

test('welcome-back only follows a genuine visit gap and never invents earlier confirmations', () => {
  assert.deepEqual(welcomeBackDays(visits, history, today), ['2026-11-26'])
  for (const dates of [[], [today], ['2026-11-26', today]]) assert.deepEqual(welcomeBackDays(dates, history, today), [])
  assert.deepEqual(welcomeBackDays(visits, [], today), [])
})

test('30 confirmed days can become 31 or 32, only through the explicitly chosen confirmations', () => {
  const options = { missingDates: welcomeBackDays(visits, history, today), today, confirmedDates: history }
  assert.deepEqual(chosenWelcomeBackDates(options), [])
  assert.deepEqual(chosenWelcomeBackDates({...options, includeMissing:true}), ['2026-11-26'])
  assert.deepEqual(chosenWelcomeBackDates({...options, includeToday:true}), [today])
  const both = chosenWelcomeBackDates({...options, includeMissing:true, includeToday:true})
  assert.deepEqual(both, ['2026-11-26', today])
  assert.equal(new Set([...history, ...both]).size, 32)
  assert.equal(history.length, 30)
})

test('already-confirmed today is excluded and long gaps leave room in the batch for today', () => {
  const missingDates = welcomeBackDays(visits, [...history, today], today)
  assert.deepEqual(chosenWelcomeBackDates({missingDates, today, includeMissing:true, includeToday:true, confirmedDates:[...history,today]}), ['2026-11-26'])
  const longGap = welcomeBackDays(['2024-01-01', today], ['2024-01-01'], today)
  assert.equal(longGap.length, 365)
  assert.equal(chosenWelcomeBackDates({missingDates:longGap, today, includeMissing:true, includeToday:true, confirmedDates:[]}).length, 366)
  assert.throws(() => chosenWelcomeBackDates({missingDates:['2026-11-28'], today, includeMissing:true, confirmedDates:[]}))
})

test('daily stories are deterministic, rotate by local date, include the actual daily words and do not mutate content', () => {
  const options = { localDate: today, encouragement: 'A synthetic daily thought.' }
  const slides = dailyStorySlides(options)
  assert.equal(slides.length, 5)
  assert.equal(new Set(slides.map(slide => slide.id)).size, 5)
  assert.deepEqual(dailyStorySlides(options), slides)
  assert.notEqual(dailyStorySlides({...options, localDate:'2026-11-28'})[0].title, slides[0].title)
  assert.equal(slides.find(slide => slide.id === 'words').title, options.encouragement)
  slides[0] = {title:'changed'}
  assert.notEqual(dailyStorySlides(options)[0].title, 'changed')
  for (const date of ['2024-02-29','2025-12-31','2026-01-01',null,'invalid']) assert.equal(dailyStorySlides({...options, localDate:date}).length, 5)
})

test('story navigation never skips past either end or wraps without a choice', () => {
  assert.equal(storySlideIndex(0,-1,5),0)
  assert.equal(storySlideIndex(4,1,5),4)
  assert.equal(storySlideIndex(1,1,5),2)
  assert.equal(storySlideIndex(1,-1,5),0)
  assert.equal(storySlideIndex(100,0,5),4)
  assert.equal(storySlideIndex(0,1,0),0)
})
