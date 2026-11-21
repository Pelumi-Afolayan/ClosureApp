import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { Window } from 'happy-dom'
import { build } from 'rolldown'
import { act, createElement } from 'react'
const browser = new Window({ url: 'https://closure.test/moderation' })
globalThis.window = browser; globalThis.document = browser.document
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__moderationApi = {}; globalThis.__moderationOnline = true
const { createRoot } = await import('react-dom/client')
const require = createRequire(import.meta.url)
const router = require('react-router')
const { output } = await build({ input: 'moderation-ui-test', platform: 'node', write: false,
 external: ['react','react/jsx-runtime','react-router','lucide-react'], output: { format: 'cjs' },
 plugins: [{ name: 'moderation-ui-harness', resolveId(source) {
  if (source === 'moderation-ui-test') return '\0moderation-test'
  if (source.endsWith('.css')) return '\0style'
  if (/\/moderationService(?:\.js)?$/.test(source)) return '\0service'
  if (/\/usePwa(?:\.js)?$/.test(source)) return '\0pwa'
 }, load(id) {
  if (id === '\0style') return ''
  if (id === '\0service') return 'export const moderationService = globalThis.__moderationApi'
  if (id === '\0pwa') return 'export function usePwa() { return {online: globalThis.__moderationOnline} }'
  if (id === '\0moderation-test') return `export {default as Moderation} from ${JSON.stringify(fileURLToPath(new URL('../src/pages/Moderation.jsx', import.meta.url)))}; export {CommunityContext} from ${JSON.stringify(fileURLToPath(new URL('../src/hooks/useCommunity.js', import.meta.url)))};`
 }, transform(code,id) { if (id.endsWith('.jsx')) return { code: `import React from 'react';\n${code}` } } }],
})
const compiled = { exports: {} }
new Function('require','module','exports', output.find(item => item.type === 'chunk').code)(require,compiled,compiled.exports)
const { Moderation, CommunityContext } = compiled.exports
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const pendingItem = { id,kind:'hard_day',body:'Synthetic pending words',status:'pending',createdAt:new Date(Date.now()-26*3600000).toISOString(),reportCount:2,parentText:null }
const settle = () => new Promise(resolve => setTimeout(resolve,0))
async function screen({ allowed = true, owner = false, online = true, urgent = false } = {}) {
 globalThis.__moderationOnline = online
 const calls = []; let enabled = true
 Object.assign(globalThis.__moderationApi, {
  isModerator: async () => { calls.push(['role']); return allowed },
  getContext: async () => ({isOwner:owner,enabled,waiting:125,urgent:urgent?1:0,oldestAt:pendingItem.createdAt}),
  getQueue: async () => { calls.push(['queue']); return [{...pendingItem,status:urgent?'urgent_review':'pending'}] },
  review: async (...args) => {calls.push(['review',...args]); return {code:'reviewed'}},
  ban: async (...args) => {calls.push(['ban',...args]); return {code:'author_paused'}},
  setEnabled: async (...args) => {calls.push(['switch',...args]); enabled=args[0]; return enabled},
 })
 const container = document.createElement('div'); document.body.appendChild(container)
 const root = createRoot(container)
 await act(async () => { root.render(createElement(router.MemoryRouter,null,createElement(CommunityContext.Provider,{value:{refresh:()=>calls.push(['refresh-member'])}},createElement(Moderation)))); await settle() })
 const button = (text, scope = container) => [...scope.querySelectorAll('button')].find(node => node.textContent === text)
 return {container,calls,button,
  async click(text,scope) { const target = button(text,scope); assert.ok(target,`Button: ${text}`); await act(async()=>{target.click();await settle()}) },
  async close() {await act(async()=>root.unmount());container.remove()},
 }
}
test('non-moderators never request queue text and normal moderators never see the owner switch',async()=>{
 let view=await screen({allowed:false})
 try {assert.equal(view.calls.some(call=>call[0]==='queue'),false);assert.match(view.container.textContent,/available to Community moderators/)}finally{await view.close()}
 view=await screen()
 try {assert.equal(view.button('Pause Community'),undefined);assert.match(view.container.textContent,/125 items waiting/);assert.match(view.container.textContent,/more than 24 hours/)}finally{await view.close()}
})
test('urgent messages cannot be approved and link to the actual procedure',async()=>{
 const view=await screen({urgent:true})
 try {assert.equal(view.button('Approve').disabled,true);assert.match(view.container.textContent,/Urgent — never publish/);assert.ok(view.container.querySelector('a[href="#urgent-procedure"]'));assert.match(view.container.textContent,/not an automated alert/)}finally{await view.close()}
})
test('approval shortcuts open a confirmation and duplicate commits send once',async()=>{
 const view=await screen()
 try {
  const card=view.container.querySelector('article')
  await act(async()=>{card.dispatchEvent(new browser.KeyboardEvent('keydown',{key:'a',altKey:true,bubbles:true}));await settle()})
  const dialog=view.container.querySelector('dialog[open]');assert.ok(dialog)
  assert.equal(view.calls.some(call=>call[0]==='review'),false)
  const confirm=view.button('Confirm review',dialog)
  await act(async()=>{confirm.click();confirm.click();await settle()})
  const reviews=view.calls.filter(call=>call[0]==='review');assert.equal(reviews.length,1)
  assert.deepEqual(reviews[0].slice(0,4),['review',id,'approve',''])
  assert.match(view.container.textContent,/Review saved/)
 }finally{await view.close()}
})
test('rejection requires a reason; bans have explicit duration and reason without identities',async()=>{
 const view=await screen()
 try {
  await view.click('Reject');let dialog=view.container.querySelector('dialog[open]')
  assert.equal(view.button('Confirm review',dialog).disabled,true)
  await act(async()=>dialog.querySelector('input[value="names_someone"]').click())
  await view.click('Confirm review',dialog)
  assert.deepEqual(view.calls.find(call=>call[0]==='review').slice(0,4),['review',id,'reject','names_someone'])
  await view.click('Ban author');dialog=view.container.querySelector('dialog[open]')
  await act(async()=>{dialog.querySelector('input[value="spam"]').click();const radios=dialog.querySelectorAll('input[name="moderation-duration"]');radios[1].click()})
  await view.click('Confirm ban',dialog)
  assert.deepEqual(view.calls.find(call=>call[0]==='ban').slice(0,4),['ban',id,30,'spam'])
  assert.match(view.container.textContent,/author’s Community access is paused/)
 }finally{await view.close()}
})
test('owner pause needs confirmation and refreshes member visibility after success',async()=>{
 const view=await screen({owner:true})
 try {
  await view.click('Pause Community');const dialog=view.container.querySelector('dialog[open]')
  assert.equal(view.calls.some(call=>call[0]==='switch'),false)
  assert.match(dialog.textContent,/up to 10 seconds/)
  await view.click('Pause Community',dialog)
  assert.deepEqual(view.calls.find(call=>call[0]==='switch').slice(0,2),['switch',false])
  assert.ok(view.calls.some(call=>call[0]==='refresh-member'))
  assert.ok(view.button('Turn Community on'))
 }finally{await view.close()}
})
test('offline console makes no requests; a revoked role clears previously mounted text',async()=>{
 let view=await screen({online:false})
 try {assert.equal(view.calls.length,0);assert.equal(view.button('Refresh queue').disabled,true);assert.match(view.container.textContent,/Nothing is sent offline/)}finally{await view.close()}
 view=await screen()
 try {
  globalThis.__moderationApi.isModerator=async()=>false
  await view.click('Refresh queue')
  assert.equal(view.container.querySelector('article'),null)
  assert.equal(view.container.textContent.includes(pendingItem.body),false)
 }finally{await view.close()}
})
test('uncertain mutation errors do not retry and never display backend error text',async()=>{
 const view=await screen()
 try {
  let requests=0
  globalThis.__moderationApi.review=async()=>{requests++;throw new Error('SENSITIVE FIXTURE')}
  await view.click('Approve');const dialog=view.container.querySelector('dialog[open]')
  await view.click('Confirm review',dialog)
  assert.equal(requests,1);assert.match(dialog.textContent,/may have reached the server/)
  assert.equal(view.container.textContent.includes('SENSITIVE'),false)
 }finally{await view.close()}
})
