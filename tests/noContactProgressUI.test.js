import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { Window } from 'happy-dom'
import { build } from 'rolldown'
import { act, createElement, useLayoutEffect, useState } from 'react'

const browser = new Window({ url: 'https://closure.test' })
globalThis.window = browser
globalThis.document = browser.document
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { createRoot } = await import('react-dom/client')
const path = relative => fileURLToPath(new URL(relative, import.meta.url))
const { output } = await build({ input: 'activity-ui-test', platform: 'node', external: ['react', 'react/jsx-runtime'], write: false,
  output: { format: 'cjs' }, plugins: [{ name: 'activity-test',
    resolveId(source) {
      if (source === 'activity-ui-test') return '\0activity-ui-test'
      if (source === 'react-router') return '\0router'
      if (source.endsWith('/activityService')) return '\0activity-service'
      if (source === '../utils/dates') return '\0dates'
      if (source.endsWith('/usePwa')) return '\0pwa'
      if (source.endsWith('.css')) return '\0css'
    },
    load(id) {
      if (id === '\0activity-ui-test') return `export {default as useDailyActivity} from ${JSON.stringify(path('../src/hooks/useDailyActivity.js'))}; export {default as CatchUp} from ${JSON.stringify(path('../src/components/NoContactCatchUp.jsx'))}; export {ActivityContext} from ${JSON.stringify(path('../src/hooks/useActivity.js'))};`
      if (id === '\0router') return `import {createElement} from 'react'; export const Link=({to,children,...props})=>createElement('a',{href:to,...props},children);`
      if (id === '\0activity-service') return `export const getActivityDates=(...args)=>globalThis.activityFixture.get(...args); export const recordAppVisit=()=>globalThis.activityFixture.visit(); export const confirmNoContact=()=>globalThis.activityFixture.today(); export const confirmNoContactDates=(...args)=>globalThis.activityFixture.confirm(...args);`
      if (id === '\0dates') return `export const getLocalDate=()=> '2026-11-24';`
      if (id === '\0pwa') return `export const usePwa=()=>({online:true});`
      if (id === '\0css') return ''
    },
  }],
})
const compiled = { exports: {} }
new Function('require', 'module', 'exports', output.find(item => item.type === 'chunk').code)(createRequire(import.meta.url), compiled, compiled.exports)
const { useDailyActivity, CatchUp, ActivityContext } = compiled.exports

async function renderTracker({ fail = false } = {}) {
  const history = Array.from({length:24}, (_, i) => new Date(Date.UTC(2026,9,30+i)).toISOString().slice(0,10))
  const calls = []
  globalThis.activityFixture = {
    get: async () => history,
    visit: () => assert.fail('No-contact reading must not record visits'),
    today: async () => { history.push('2026-11-24'); return '2026-11-24' },
    confirm: async dates => { calls.push(dates); if (fail) throw new Error('Offline'); history.push(...dates); return dates },
  }
  let tracker
  function Harness() {
    const value = useDailyActivity('noContact', 'owner', 'Africa/Lagos')
    useLayoutEffect(() => { tracker = value }, [value])
    const [catchUpDismissedDay, dismissCatchUpDay] = useState('')
    return createElement(ActivityContext.Provider, {value:{noContact:value, catchUpDismissedDay, dismissCatchUpDay}}, createElement(CatchUp))
  }
  const container = document.createElement('div'); document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => root.render(createElement(Harness)))
  return { container, calls, tracker: () => tracker, async close() { await act(async () => root.unmount()); container.remove() } }
}

test('real activity hook retains 24 days, prompt saves only the missing day, and today reaches 26', async () => {
  const view = await renderTracker()
  try {
    assert.equal(view.tracker().current, 24)
    assert.equal(view.calls.length, 0)
    assert.match(view.container.textContent, /23 Nov 2026/)
    await act(async () => view.container.querySelector('button').click())
    assert.deepEqual(view.calls, [['2026-11-23']])
    assert.equal(view.tracker().current, 25)
    assert.equal(view.container.querySelector('section'), null)
    await act(async () => view.tracker().confirmToday())
    assert.equal(view.tracker().current, 26)
    await act(async () => view.tracker().retry())
    assert.equal(view.tracker().current, 26, 'refresh retains the server-confirmed progress')
  } finally { await view.close() }
})

test('dismissing catch-up never confirms dates or changes the retained count', async () => {
  const view = await renderTracker()
  try {
    await act(async () => [...view.container.querySelectorAll('button')].find(button => button.textContent === 'Not now').click())
    assert.equal(view.container.querySelector('section'), null)
    assert.equal(view.tracker().current, 24)
    assert.equal(view.calls.length, 0)
  } finally { await view.close() }
})

test('failed confirmation preserves the total and reports uncertainty instead of adding credit', async () => {
  const view = await renderTracker({fail:true})
  try {
    await act(async () => view.container.querySelector('button').click())
    assert.equal(view.tracker().current, 24)
    assert.match(view.tracker().error, /couldn’t verify/)
    assert.equal(view.tracker().message, '')
  } finally { await view.close() }
})
