import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { Window } from 'happy-dom'
import { build } from 'rolldown'
import { act, createElement, useLayoutEffect, useState } from 'react'

const browser = new Window({ url: 'https://closure.test/community' })
globalThis.window = browser
globalThis.document = browser.document
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__communityOnline = true
globalThis.__communityApi = {}
const { createRoot } = await import('react-dom/client')
const require = createRequire(import.meta.url)
let supportCalls = 0
const router = require('react-router')
const { output } = await build({ input: 'community-ui-test', platform: 'node', write: false,
  external: ['react', 'react/jsx-runtime', 'react-router', 'lucide-react'], output: { format: 'cjs' },
  plugins: [{ name: 'community-ui-harness',
    resolveId(source) {
      if (source === 'community-ui-test') return '\0community-ui-test'
      if (source.endsWith('.css')) return '\0empty-style'
      if (/\/communityService(?:\.js)?$/.test(source)) return '\0community-service'
      if (/\/usePwa(?:\.js)?$/.test(source)) return '\0community-pwa'
    },
    load(id) {
      if (id === '\0empty-style') return ''
      if (id === '\0community-service') return 'export const communityService = globalThis.__communityApi'
      if (id === '\0community-pwa') return 'export function usePwa() { return { online: globalThis.__communityOnline } }'
      if (id === '\0community-ui-test') return `export { default as Community } from ${JSON.stringify(fileURLToPath(new URL('../src/pages/Community.jsx', import.meta.url)))}; export { CommunityContext } from ${JSON.stringify(fileURLToPath(new URL('../src/hooks/useCommunity.js', import.meta.url)))}; export { default as CommunityLeaveSettings } from ${JSON.stringify(fileURLToPath(new URL('../src/components/CommunityLeaveSettings.jsx', import.meta.url)))};`
    },
    transform(code, id) { if (id.endsWith('.jsx')) return { code: `import React from 'react';\n${code}` } },
  }],
})
const compiled = { exports: {} }
new Function('require', 'module', 'exports', output.find(item => item.type === 'chunk').code)(name => name === 'react-router'
  ? { ...router, useOutletContext: () => ({ openSupport: () => { supportCalls++ } }) } : require(name), compiled, compiled.exports)
const { Community, CommunityContext, CommunityLeaveSettings } = compiled.exports
const messageId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const presetId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const settle = () => new Promise(resolve => setTimeout(resolve, 0))
async function screen({ membership = 'active', online = true, version = 1, sendResult = { code: 'sent', showSupport: false }, enabled = true, settings = false } = {}) {
  const calls = []
  globalThis.__communityOnline = online
  supportCalls = 0
  Object.assign(globalThis.__communityApi, {
    getNextMessage: async exclude => exclude ? null : { id: messageId, body: 'A synthetic difficult day.', dayLabel: 'today' },
    getRandomEncouragement: async () => ({ id: messageId, body: 'A synthetic encouragement.', dayLabel: 'this week' }),
    getPresets: async () => [{ id: presetId, body: 'One day at a time.' }],
    getMyMessages: async () => [],
    acceptGuidelines: async (adult, guidelineVersion) => { calls.push(['accept', adult, guidelineVersion]); return { accepted: true, guidelinesVersion: guidelineVersion } },
    sendEncouragement: async (...args) => { calls.push(['send', ...args]); return sendResult },
    reportMessage: async (...args) => { calls.push(['report', ...args]); return { code: 'reported' } },
    leave: async (...args) => { calls.push(['leave', ...args]); return { code: 'left' } },
    hideMessage: async (...args) => { calls.push(['hide', ...args]); return { code: 'hidden' } },
  })
  let setContext
  function Harness() {
    const [state, setState] = useState({ status: { enabled, membership, guidelinesVersion: version, joined: membership !== 'guidelines_required' }, loading: false, error: null, online, canRequest: online })
    useLayoutEffect(() => { setContext = setState }, [])
    const value = { ...state, refresh: async () => {}, accepted: () => setState(previous => ({ ...previous, status: { ...previous.status, membership: 'active', joined: true } })), left: () => setState(previous => ({ ...previous, status: { ...previous.status, membership: 'guidelines_required', joined: false } })) }
    return createElement(CommunityContext.Provider, { value }, createElement(settings ? CommunityLeaveSettings : Community))
  }
  const container = document.createElement('div'); document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => { root.render(createElement(router.MemoryRouter, null, createElement(Harness))); await settle() })
  return { container, calls,
    async click(text) {
      const button = [...container.querySelectorAll('button')].find(node => node.textContent.startsWith(text))
      assert.ok(button, `Button available: ${text}`)
      await act(async () => { button.click(); await settle() })
    },
    async update(update) { await act(async () => { setContext(update); await settle() }) },
    async close() { await act(async () => root.unmount()); container.remove() },
  }
}

test('real member UI requires both consent choices and opens exactly four options after acceptance', async () => {
  const view = await screen({ membership: 'guidelines_required' })
  try {
    const join = () => [...view.container.querySelectorAll('button')].find(node => node.textContent === 'Join Community')
    assert.equal(join().disabled, true)
    const choices = view.container.querySelectorAll('input[type="checkbox"]')
    await act(async () => choices[0].click()); assert.equal(join().disabled, true)
    await act(async () => choices[1].click()); assert.equal(join().disabled, false)
    await view.click('Join Community')
    assert.deepEqual(view.calls[0], ['accept', true, 1])
    assert.equal(view.container.querySelectorAll('.community-option').length, 4)
    assert.equal(view.container.querySelector('input[type="checkbox"]'), null)
  } finally { await view.close() }
})

test('preset sends are explicit, deduplicated during a request, and do not attach personal data', async () => {
  const view = await screen()
  try {
    await view.click('Encourage someone')
    const preset = [...view.container.querySelectorAll('button')].find(node => node.textContent === 'One day at a time.')
    assert.ok(preset)
    await act(async () => { preset.click(); preset.click(); await settle() })
    const sends = view.calls.filter(call => call[0] === 'send')
    assert.equal(sends.length, 1)
    assert.equal(sends[0][1], messageId)
    assert.equal(sends[0][2], 'One day at a time.')
    assert.equal(sends[0][3], presetId)
    assert.match(view.container.textContent, /Thank you for offering a little kindness/)
  } finally { await view.close() }
})

test('reporting requires an explicit reason confirmation and uses no free text', async () => {
  const view = await screen()
  try {
    await view.click('Receive a word of encouragement'); await view.click('Report')
    assert.ok(view.container.querySelector('dialog[open]'))
    assert.equal(view.calls.length, 0)
    await view.click('Send report')
    assert.equal(view.calls[0][0], 'report')
    assert.equal(view.calls[0][1], messageId)
    assert.equal(view.calls[0][2], 'other')
  } finally { await view.close() }
})

test('urgent outcomes open a gentle dialog and its Support action still works offline', async () => {
  const view = await screen({ sendResult: { code: 'daily_limit', showSupport: true } })
  try {
    await view.click('Encourage someone'); await view.click('One day at a time.')
    assert.match(view.container.querySelector('dialog[open]').textContent, /You deserve real support/)
    assert.ok(!view.container.querySelector('dialog[open]').textContent.includes('flagged'))
    globalThis.__communityOnline = false
    await view.update(previous => ({ ...previous, online: false, canRequest: false }))
    const support = [...view.container.querySelectorAll('button')].find(node => node.textContent === 'Open support')
    assert.equal(support.disabled, false)
    await view.click('Open support')
    assert.equal(supportCalls, 1)
  } finally { await view.close() }
})

test('unknown guidelines, a paused switch and a paused account do not expose member options', async () => {
  for (const configuration of [{ version: 2 }, { enabled: false }, { membership: 'paused' }]) {
    const view = await screen(configuration)
    try { assert.equal(view.container.querySelectorAll('.community-option').length, 0) }
    finally { await view.close() }
  }
  const view = await screen({ online: false })
  try {
    await view.click('Share how I’m feeling today')
    assert.match(view.container.textContent, /while you’re offline/)
    const send = [...view.container.querySelectorAll('button')].find(node => node.textContent === 'Send for review')
    assert.equal(send.disabled, true)
    assert.equal(view.calls.length, 0)
  } finally { await view.close() }
})

test('leaving is available even while the switch is off and needs an explicit destructive confirmation', async () => {
  const view = await screen({ enabled: false, settings: true })
  try {
    await view.click('Leave community')
    assert.ok(view.container.querySelector('dialog[open]'))
    assert.match(view.container.querySelector('dialog[open]').textContent, /journal, letters, moods and story stay/)
    assert.equal(view.calls.length, 0)
    await view.click('Leave and delete my messages')
    assert.equal(view.calls.filter(call => call[0] === 'leave').length, 1)
    assert.match(view.container.textContent, /You’ve left Community/)
    assert.equal(view.container.querySelector('dialog[open]'), null)
  } finally { await view.close() }
})

test('a live switch change removes member content from the current screen', async () => {
  const view = await screen()
  try {
    await view.click('Encourage someone')
    assert.match(view.container.textContent, /synthetic difficult day/)
    await view.update(previous => ({ ...previous, status: { ...previous.status, enabled: false } }))
    assert.match(view.container.textContent, /Community is paused for now/)
    assert.ok(!view.container.textContent.includes('synthetic difficult day'))
  } finally { await view.close() }
})
