import { useEffect, useId, useRef, useState } from 'react'
import { Link, useOutletContext } from 'react-router'
import { Heart, HeartHandshake, Mail, MessageCircle } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import PageShell from '../components/PageShell'
import Button from '../components/ui/Button'
import Notice from '../components/ui/Notice'
import LoadingPlaceholder from '../components/ui/LoadingPlaceholder'
import CommunityDialog from '../components/CommunityDialog'
import CommunityMessageActions from '../components/CommunityMessageActions'
import { communityGuidelines, communityContactLine } from '../data/communityGuidelines'
import { communityService } from '../services/communityService'
import { useCommunity } from '../hooks/useCommunity'
import useCommunityTask from '../hooks/useCommunityTask'
import { communityLength, communityGate, communityStatusLabel, communityErrorCopy, communityResultCopy, validateCommunityText } from '../utils/community'
import '../styles/Community.css'

const options = [
  { id: 'share', title: 'Share how I’m feeling today', text: 'A short message, shared after a review.', Icon: MessageCircle },
  { id: 'encourage', title: 'Encourage someone', text: 'Offer a little kindness, one message at a time.', Icon: HeartHandshake },
  { id: 'receive', title: 'Receive a word of encouragement', text: 'A small reminder that you’re not alone.', Icon: Heart },
  { id: 'messages', title: 'My messages', text: 'Your posts and the encouragement you’ve received.', Icon: Mail },
]

function Guidelines() {
  const community = useCommunity()
  const task = useCommunityTask()
  const [adult, setAdult] = useState(false)
  const [agree, setAgree] = useState(false)
  return <section className="community-panel">
    <h2>Before you join</h2>
    <p className="community-muted">Guidelines · version {community.status.guidelinesVersion}</p>
    <ul className="community-guidelines">
      {communityGuidelines[community.status.guidelinesVersion].map(line => <li key={line}>{line}</li>)}
    </ul>
    <p>Other members and app moderators aren’t shown your account details. People may recognise identifying text, and authorised database operators can access stored messages.</p>
    <label className="community-check"><input type="checkbox" checked={adult} disabled={task.busy} onChange={event => setAdult(event.target.checked)} />I am 18 or older</label>
    <label className="community-check"><input type="checkbox" checked={agree} disabled={task.busy} onChange={event => setAgree(event.target.checked)} />I agree to these guidelines</label>
    <Notice variant="error">{task.error}</Notice>
    <div className="community-actions">
      <Button type="button" requiresConnection disabled={!adult || !agree || task.busy || !community.canRequest} onClick={() => {
        if (adult && agree) task.run(signal => communityService.acceptGuidelines(adult, community.status.guidelinesVersion, signal), () => community.accepted())
      }}>{task.busy ? 'Joining…' : 'Join Community'}</Button>
      <Link to="/today">Not now</Link>
    </div>
  </section>
}

function TextBox({ body, setBody, id, disabled }) {
  const count = communityLength(body)
  return <div className="community-composer">
    <label htmlFor={id}>Your message</label>
    <textarea id={id} value={body} rows={4} disabled={disabled} aria-describedby={`${id}-hint ${id}-count`}
      onChange={event => setBody(event.target.value)} />
    <div className="community-composer__hint">
      <p id={`${id}-hint`}>No names or contact details. Custom words are reviewed before sharing. Drafts here aren’t saved.</p>
      <p id={`${id}-count`} aria-live="polite">{count} / 140 characters</p>
    </div>
    {body.trim() && <div className="community-preview" aria-label="Message preview"><span>Preview</span><p>{body.trim()}</p></div>}
    {count > 140 && <p role="status">Please shorten your message to 140 characters or fewer.</p>}
  </div>
}

function ShareMessage({ onUrgent, onBack }) {
  const id = useId()
  const community = useCommunity()
  const task = useCommunityTask()
  const [body, setBody] = useState('')
  const [notice, setNotice] = useState('')
  return <section className="community-panel">
    <h2>Share how I’m feeling today</h2>
    <p>A few fresh words are enough. Your other writing stays in your personal space.</p>
    <TextBox id={id} body={body} setBody={value => { setBody(value); setNotice('') }} disabled={task.busy} />
    <Notice variant="error">{task.error}</Notice>
    <Notice>{notice}</Notice>
    <div className="community-actions">
      <Button type="button" requiresConnection disabled={Boolean(validateCommunityText(body)) || task.busy || !community.canRequest} onClick={() => task.run(signal => communityService.submitHardDay(body, signal), result => {
        if (result.showSupport) { setBody(''); onUrgent(); return }
        setNotice(communityResultCopy(result.code))
        if (result.code === 'waiting_review') setBody('')
      }, { writing: true })}>{task.busy ? 'Sending…' : 'Send for review'}</Button>
      <Button type="button" variant="quiet" disabled={task.busy} onClick={onBack}>Cancel</Button>
    </div>
  </section>
}

function MessageExperience({ encourage, onUrgent }) {
  const community = useCommunity()
  const { online, canRequest, refresh } = community
  const task = useCommunityTask()
  const id = useId()
  const [target, setTarget] = useState('someone')
  const [selection, setSelection] = useState({ exclude: null, attempt: 0 })
  const [loaded, setLoaded] = useState({ key: '', message: null, presets: [], error: '' })
  const [custom, setCustom] = useState(false)
  const [body, setBody] = useState('')
  const [notice, setNotice] = useState('')
  const key = `${encourage}:${target}:${selection.attempt}`
  const loading = loaded.key !== key
  const message = loading ? null : loaded.message
  const anyone = encourage && target === 'anyone'
  useEffect(() => {
    if (!canRequest || loaded.key === key) return
    const controller = new AbortController()
    let active = true
    const request = anyone ? Promise.resolve(null) : encourage
      ? communityService.getNextMessage(selection.exclude, controller.signal)
      : communityService.getRandomEncouragement(selection.exclude, controller.signal)
    Promise.all([request, encourage ? communityService.getPresets(controller.signal) : Promise.resolve([])])
      .then(([next, presets]) => { if (active) setLoaded({ key, message: next, presets, error: '' }) })
      .catch(error => { if (active) { setLoaded({ key, message: null, presets: [], error: communityErrorCopy(error) }); if (error.kind?.startsWith('community_')) refresh() } })
    return () => { active = false; controller.abort() }
  }, [key, encourage, anyone, selection.exclude, online, canRequest, refresh, loaded.key])
  const blocked = task.busy || loading || !community.canRequest
  function another(text = '') {
    setNotice(text)
    setSelection(previous => ({ exclude: message?.id || previous.exclude, attempt: previous.attempt + 1 }))
  }
  function send(text, presetId = null) {
    task.run(signal => communityService.sendEncouragement(anyone ? null : message.id, text, presetId, signal), result => {
      if (result.showSupport) { setBody(''); setCustom(false); onUrgent(); return }
      setNotice(communityResultCopy(result.code))
      if (['sent', 'waiting_review'].includes(result.code)) {
        setBody(''); setCustom(false)
        if (!anyone) another(communityResultCopy(result.code))
      } else if (result.code === 'message_unavailable') another(communityResultCopy(result.code))
    }, { writing: true })
  }
  return <section className="community-panel">
    <h2>{encourage ? 'Encourage someone' : 'Receive a word of encouragement'}</h2>
    {encourage && <div className="community-target" role="group" aria-label="Who is this encouragement for?">
      <Button type="button" secondary aria-pressed={!anyone} disabled={task.busy} onClick={() => setTarget('someone')}>Reply to someone</Button>
      <Button type="button" secondary aria-pressed={anyone} disabled={task.busy} onClick={() => setTarget('anyone')}>A word for anyone</Button>
    </div>}
    <Notice>{notice}</Notice>
    {loading && community.online ? <LoadingPlaceholder label="Finding a message…" /> : loaded.error ? <>
      <Notice variant="error">{loaded.error}</Notice>
      <Button type="button" secondary requiresConnection disabled={!community.canRequest} onClick={() => setSelection(previous => ({ ...previous, attempt: previous.attempt + 1 }))}>Try again</Button>
    </> : <>
      {anyone ? <p>Leave a short word that another member can receive. It isn’t sent to a named person.</p> : message ? <article className="community-message">
        <p className="community-muted">{message.dayLabel === 'today' ? 'Today' : message.dayLabel === 'this week' ? 'This week' : 'Earlier'}</p>
        <blockquote>{message.body}</blockquote>
      </article> : <p>{community.online ? 'There isn’t another message available right now. You can return whenever you like.' : 'Reconnect to find a message.'}</p>}
      {encourage && !message && !anyone && !loading && <Button type="button" secondary onClick={() => setTarget('anyone')}>Leave a word for anyone</Button>}
      {encourage && (message || anyone) && <>
        <div className="community-presets" role="group" aria-label="Approved phrases, send with one tap">
          {loaded.presets.map(preset => <Button type="button" secondary requiresConnection key={preset.id} disabled={blocked} onClick={() => send(preset.body, preset.id)}>{preset.body}</Button>)}
        </div>
        <p className="community-muted">These reviewed phrases send with one tap.</p>
        {!custom ? <Button type="button" variant="quiet" disabled={task.busy} onClick={() => setCustom(true)}>Write my own</Button> : <>
          <TextBox id={id} body={body} setBody={setBody} disabled={task.busy} />
          <div className="community-actions">
            <Button type="button" requiresConnection disabled={blocked || Boolean(validateCommunityText(body))} onClick={() => send(body)}>Send for review</Button>
            <Button type="button" variant="quiet" disabled={task.busy} onClick={() => { setCustom(false); setBody('') }}>No custom message</Button>
          </div>
        </>}
      </>}
      {!anyone && <Button type="button" secondary requiresConnection disabled={blocked || !message} onClick={() => another()}>{encourage ? 'Skip' : 'Another'}</Button>}
      {message && <CommunityMessageActions key={message.id} message={message} disabled={task.busy} onChanged={another} />}
    </>}
    <Notice variant="error">{task.error}</Notice>
  </section>
}

function MyMessages() {
  const community = useCommunity()
  const { online, canRequest, refresh } = community
  const task = useCommunityTask()
  const [page, setPage] = useState({ offset: 0, attempt: 0 })
  const [loaded, setLoaded] = useState({ key: '', rows: [], error: '' })
  const [notice, setNotice] = useState('')
  const [deleting, setDeleting] = useState(null)
  const key = `${page.offset}:${page.attempt}`
  const loading = loaded.key !== key
  useEffect(() => {
    if (!canRequest || loaded.key === key) return
    const controller = new AbortController()
    let active = true
    communityService.getMyMessages(page.offset, controller.signal)
      .then(rows => { if (active) setLoaded({ key, rows, error: '' }) })
      .catch(error => { if (active) { setLoaded({ key, rows: [], error: communityErrorCopy(error) }); if (error.kind?.startsWith('community_')) refresh() } })
    return () => { active = false; controller.abort() }
  }, [key, page.offset, online, canRequest, refresh, loaded.key])
  function reload(message) { setNotice(message); setPage(previous => ({ ...previous, attempt: previous.attempt + 1 })) }
  return <section className="community-panel">
    <h2>My messages</h2>
    <p>Your posts and approved encouragements received in reply. Account details are never attached here.</p>
    <Notice>{notice}</Notice>
    {loading && community.online ? <LoadingPlaceholder label="Loading your messages…" /> : loaded.error ? <>
      <Notice variant="error">{loaded.error}</Notice>
      <Button type="button" secondary requiresConnection disabled={!community.canRequest} onClick={() => reload('')}>Try again</Button>
    </> : <>
      {!loaded.rows.length && <p>{community.online ? 'No messages here yet. You can share a few words whenever you choose.' : 'Reconnect to load your messages.'}</p>}
      <div className="community-message-list">
        {loaded.rows.map(message => <article key={message.id} className="community-message">
          <p className="community-muted">{message.kind === 'hard_day' ? 'Your post' : 'Encouragement for you'} · {message.dayLabel === 'today' ? 'Today' : message.dayLabel === 'this week' ? 'This week' : 'Earlier'}</p>
          <blockquote>{message.body}</blockquote>
          {message.kind === 'hard_day' ? <>
            <p>{communityStatusLabel(message.status)}</p>
            <Button type="button" variant="quiet" requiresConnection disabled={task.busy || !community.canRequest} onClick={() => { task.clearError(); setDeleting(message.id) }}>Delete my post</Button>
          </> : <CommunityMessageActions message={message} disabled={task.busy} onChanged={reload} />}
        </article>)}
      </div>
    </>}
    <div className="community-actions">
      <Button type="button" secondary requiresConnection disabled={loading || task.busy || page.offset === 0 || !community.canRequest} onClick={() => setPage({ offset: Math.max(0, page.offset - 20), attempt: 0 })}>Previous</Button>
      <Button type="button" secondary requiresConnection disabled={loading || task.busy || loaded.rows.length < 20 || !community.canRequest} onClick={() => setPage({ offset: page.offset + 20, attempt: 0 })}>Next</Button>
    </div>
    <CommunityDialog open={Boolean(deleting)} title="Delete this post?" actionDisabled={!community.canRequest} busy={task.busy} error={task.error} onClose={() => setDeleting(null)} actionLabel="Delete my post" action={() => task.run(signal => communityService.deleteMessage(deleting, signal), result => {
      if (result.code === 'deleted') { setDeleting(null); reload(communityResultCopy(result.code)) }
    }, { writing: true })}>
      <p>This permanently deletes your post and the replies to it. Your other writing stays as it is.</p>
    </CommunityDialog>
  </section>
}

export default function Community() {
  const community = useCommunity()
  const { openSupport } = useOutletContext()
  const [panel, setPanel] = useState('home')
  const stageRef = useRef(null)
  useEffect(() => { stageRef.current?.focus() }, [panel])
  const [urgent, setUrgent] = useState(false)
  const gate = communityGate(community.status)
  let content
  if (community.loading && community.online) content = <LoadingPlaceholder label="Opening Community…" />
  else if (gate === 'unavailable') content = <section className="community-panel"><p>{community.online ? 'Community is unavailable right now. Your personal space is still here.' : 'Reconnect to open Community. Your personal space is still here.'}</p><Button type="button" secondary requiresConnection onClick={community.refresh}>Try again</Button><Link to="/today">Back to Today</Link></section>
  else if (gate === 'paused') content = <section className="community-panel"><h2>Community is paused for now</h2><p>Your personal space is still here.</p><Link to="/today">Back to Today</Link></section>
  else if (gate === 'banned') content = <section className="community-panel"><p>Community is paused for your account.</p>{communityContactLine && <p>{communityContactLine}</p>}<Link to="/today">Back to Today</Link></section>
  else if (gate === 'update') content = <section className="community-panel"><p>These guidelines are newer than this version of Closure. Please update the app before joining Community.</p><Link to="/today">Back to Today</Link></section>
  else if (gate === 'guidelines') content = <Guidelines key={community.status.guidelinesVersion} />
  else content = <>
    {panel !== 'home' && <Button type="button" variant="quiet" onClick={() => setPanel('home')}>Back to Community</Button>}
    {panel === 'home' ? <div className="community-options">
      {options.map(({ id, title, text, Icon }) => <button type="button" key={id} className="community-option" onClick={() => setPanel(id)}>
        <Icon size={24} aria-hidden="true" /><span><strong>{title}</strong><span>{text}</span></span>
      </button>)}
    </div> : panel === 'share' ? <ShareMessage onUrgent={() => setUrgent(true)} onBack={() => setPanel('home')} />
      : panel === 'messages' ? <MyMessages /> : <MessageExperience key={panel} encourage={panel === 'encourage'} onUrgent={() => setUrgent(true)} />}
  </>
  return <PageShell width="narrow" className="community-page">
    <PageHeader title="Community" subtitle="A little kindness, offered at your own pace." />
    {!community.online && <Notice>Community needs a connection. Sending, finding messages and other actions are paused while you’re offline.</Notice>}
    {community.error && community.status?.enabled && <div><Notice>We couldn’t refresh Community’s status. Reconnect or try again before taking an action.</Notice><Button type="button" secondary requiresConnection onClick={community.refresh}>Refresh status</Button></div>}
    <div ref={stageRef} className="community-stage" tabIndex={-1} aria-label="Community content">{content}</div>
    <CommunityDialog open={urgent} title="You deserve real support" onClose={() => setUrgent(false)} actionLabel="Open support" requiresConnection={false} action={() => { setUrgent(false); openSupport() }}>
      <p>It sounds like today is really heavy. You deserve real support.</p>
      <p>Your message wasn’t shared. Community offers encouragement; this moment deserves support beyond a message.</p>
    </CommunityDialog>
  </PageShell>
}
