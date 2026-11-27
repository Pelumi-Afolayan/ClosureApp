import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { Window } from 'happy-dom'
import { build } from 'rolldown'
import { act, createElement, useLayoutEffect, useState } from 'react'
import { confirmationDaysEndingOn } from '../src/utils/noContactHistory.js'
import { dailyStorySlides } from '../src/utils/dailyStories.js'

const browser = new Window({ url: 'https://closure.test/today' })
globalThis.window = browser
globalThis.document = browser.document
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { createRoot } = await import('react-dom/client')
const require = createRequire(import.meta.url)
const { MemoryRouter } = require('react-router')
const path = relative => fileURLToPath(new URL(relative, import.meta.url))
const {output} = await build({input:'return-stories-test', platform:'node', write:false, external:['react','react/jsx-runtime','react-router','lucide-react'], output:{format:'cjs'},
  plugins:[{name:'return-stories-test', resolveId(source) {
    if (source === 'return-stories-test') return '\0return-stories-test'
    if (source.endsWith('.css')) return '\0css'
    if (source.endsWith('/usePwa')) return '\0pwa'
  }, load(id) {
    if (id === '\0css') return ''
    if (id === '\0pwa') return 'export const usePwa=()=>({online:globalThis.testOnline});'
    if (id === '\0return-stories-test') return `export {default as WelcomeBack} from ${JSON.stringify(path('../src/components/WelcomeBack.jsx'))}; export {ActivityContext} from ${JSON.stringify(path('../src/hooks/useActivity.js'))}; export {default as Viewer} from ${JSON.stringify(path('../src/components/DailyStoryViewer.jsx'))};`
  }}],
})
const compiled={exports:{}}
new Function('require','module','exports',output.find(item=>item.type==='chunk').code)(require,compiled,compiled.exports)
const {WelcomeBack,ActivityContext,Viewer}=compiled.exports
const today='2026-11-27'
const history=confirmationDaysEndingOn(30,'2026-11-25',today)
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function until(read) {
  const deadline=Date.now()+10000
  while(Date.now()<deadline) {
    let done
    await act(async()=>{done=read(); if(!done) await delay(25)})
    if(done) return
  }
  assert.fail('UI did not reach the expected state')
}
async function welcome({fail=false,loading=false,recordedToday=false,online=true,visits=['2026-11-25',today],route='/today'}={}) {
  globalThis.testOnline=online
  const calls=[]
  let update, state
  function Harness() {
    const [dates,setDates]=useState(recordedToday?[...history,today]:history)
    const [busy,setBusy]=useState(false)
    const [error,setError]=useState('')
    const [pending,setPending]=useState(loading)
    const [welcomeDismissedDay,dismissWelcomeDay]=useState('')
    const [catchUpDismissedDay,dismissCatchUpDay]=useState('')
    useLayoutEffect(()=>{update=setPending; state={dates,welcomeDismissedDay,catchUpDismissedDay}},[dates,welcomeDismissedDay,catchUpDismissedDay])
    const noContact={dates,today,current:new Set(dates).size,loading:pending,saving:busy,error,recordedToday:dates.includes(today),
      retry:()=>setError(''), async confirmDates(chosen) {
        calls.push(chosen)
        setBusy(true)
        await Promise.resolve()
        if(fail) {setError('Could not verify the save. Refresh before trying again.');setBusy(false);return false}
        setDates(previous=>[...new Set([...previous,...chosen])]);setBusy(false);return true
      },
    }
    return createElement(ActivityContext.Provider,{value:{app:{today,dates:visits,loading:false,error:''},noContact,welcomeDismissedDay,dismissWelcomeDay,dismissCatchUpDay}},createElement(WelcomeBack))
  }
  const container=document.createElement('div');document.body.appendChild(container)
  const root=createRoot(container)
  await act(async()=>root.render(createElement(MemoryRouter,{initialEntries:[route]},createElement(Harness))))
  return {container,calls,state:()=>state, async ready(){await act(async()=>update(false))}, async close(){await act(async()=>root.unmount());container.remove()}}
}
const click = async element => {assert.ok(element); await act(async()=>element.click())}
const button = (container,text) => [...container.querySelectorAll('button')].find(item=>item.textContent===text)

test('welcome-back opens before interacting with home; explicit yesterday and today choices turn 30 into 32',async()=>{
  const view=await welcome()
  try {
    assert.equal(view.container.querySelector('dialog').open,true)
    assert.equal(view.calls.length,0)
    const checks=view.container.querySelectorAll('input')
    assert.equal(checks.length,2)
    assert.equal(checks[0].checked,false)
    assert.equal(checks[1].checked,false)
    assert.match(view.container.textContent,/yesterday/)
    await click(checks[0]);await click(checks[1])
    assert.match(view.container.textContent,/become 32/)
    await click(button(view.container,'Save chosen days'))
    assert.deepEqual(view.calls,[['2026-11-26',today]])
    assert.equal(view.state().dates.length,32)
    assert.match(view.container.textContent,/total is now 32/)
    await click(button(view.container,'Continue to my space'))
    assert.equal(view.container.querySelector('dialog').open,false)
    assert.equal(view.state().welcomeDismissedDay,today)
    assert.equal(view.state().catchUpDismissedDay,today)
  }finally{await view.close()}
})

test('skip and Escape do not add days; an optional reason does not leave this screen',async()=>{
  for(const escape of [false,true]) {
    const view=await welcome()
    try {
      await click(button(view.container,'Life got busy'))
      assert.equal(view.calls.length,0)
      if(escape) await act(async()=>view.container.querySelector('dialog').dispatchEvent(new browser.Event('cancel',{cancelable:true})))
      else await click(button(view.container,'Not now, continue'))
      assert.equal(view.container.querySelector('dialog').open,false)
      assert.equal(view.state().dates.length,30)
      assert.equal(view.calls.length,0)
      assert.equal(browser.localStorage.length,0)
    }finally{await view.close()}
  }
})

test('a failed save stays in the dialog with the original count and a refresh action',async()=>{
  const view=await welcome({fail:true})
  try {
    await click(view.container.querySelector('input'))
    await click(button(view.container,'Save chosen days'))
    assert.equal(view.container.querySelector('dialog').open,true)
    assert.equal(view.state().dates.length,30)
    assert.match(view.container.textContent,/Could not verify/)
    assert.ok(button(view.container,'Refresh recorded days'))
    assert.equal(button(view.container,'Save chosen days').disabled,true)
  }finally{await view.close()}
})

test('loading waits, no visit gap does not prompt, and a confirmed today is never offered twice',async()=>{
  let view=await welcome({loading:true})
  try {assert.equal(view.container.querySelector('dialog').open,false);await view.ready();assert.equal(view.container.querySelector('dialog').open,true)}finally{await view.close()}
  view=await welcome({visits:['2026-11-26',today]})
  try {assert.equal(view.container.querySelector('dialog').open,false)}finally{await view.close()}
  view=await welcome({recordedToday:true})
  try {assert.equal(view.container.querySelectorAll('input').length,1);await click(view.container.querySelector('input'));await click(button(view.container,'Save chosen days'));assert.deepEqual(view.calls,[['2026-11-26']]);assert.equal(view.state().dates.length,32)}finally{await view.close()}
})

test('Support dialogs take priority and the welcome waits without stacking; urgent flow is not interrupted',async()=>{
  const support=document.createElement('dialog');document.body.appendChild(support);support.showModal()
  const view=await welcome()
  try {
    assert.equal(view.container.querySelector('dialog').open,false)
    support.close()
    await until(()=>view.container.querySelector('dialog').open)
  }finally{support.remove();await view.close()}
  const urgent=await welcome({route:'/no-contact/urge'})
  try {assert.equal(urgent.container.querySelector('dialog').open,false)}finally{await urgent.close()}
})

test('offline cannot submit confirmations and skipping still works',async()=>{
  const view=await welcome({online:false})
  try {
    await click(view.container.querySelector('input'))
    assert.equal(button(view.container,'Save chosen days').disabled,true)
    await click(button(view.container,'Not now, continue'))
    assert.equal(view.calls.length,0)
  }finally{await view.close()}
})

test('daily story tap, Back, segments, keyboard and finish work without timed progress or storage',async()=>{
  const container=document.createElement('div');document.body.appendChild(container)
  const root=createRoot(container)
  const slides=dailyStorySlides({localDate:today,encouragement:'A synthetic daily thought.'})
  await act(async()=>root.render(createElement(Viewer,{slides,localDate:today})))
  try {
    await click(container.querySelector('[aria-label="Open For today stories"]'))
    const dialog=container.querySelector('dialog')
    assert.equal(dialog.open,true)
    assert.match(container.textContent,/1 of 5/)
    assert.equal(container.querySelector('[aria-label="Previous slide"]').disabled,true)
    await click(container.querySelector('[aria-label="Tap to advance story"]'))
    assert.match(container.textContent,/2 of 5/)
    await click(container.querySelector('[aria-label="Next slide"]'))
    assert.match(container.textContent,/A synthetic daily thought/)
    await click(container.querySelector('[aria-label="Previous slide"]'))
    assert.match(container.textContent,/2 of 5/)
    await click(container.querySelector('[aria-label^="Slide 5:"]'))
    assert.match(container.textContent,/5 of 5/)
    await act(async()=>dialog.dispatchEvent(new browser.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true})))
    assert.match(container.textContent,/4 of 5/)
    await click(container.querySelector('[aria-label="Next slide"]'))
    await click(container.querySelector('[aria-label="Finish For today"]'))
    assert.equal(dialog.open,false)
    await click(container.querySelector('[aria-label="Open For today stories"]'))
    assert.match(container.textContent,/1 of 5/)
    await click(container.querySelector('[aria-label="Close For today"]'))
    assert.equal(dialog.open,false)
    assert.equal(browser.localStorage.length,0)
  }finally{await act(async()=>root.unmount());container.remove()}
})
