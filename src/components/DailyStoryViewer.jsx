import { useId, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { storySlideIndex } from '../utils/dailyStories'
import '../styles/DailyStories.css'

export default function DailyStoryViewer({ slides, localDate }) {
  const ref = useRef(null)
  const id = useId()
  const [index, setIndex] = useState(0)
  const current = storySlideIndex(index, 0, slides.length)
  const slide = slides[current]
  const last = current === slides.length - 1

  function open() {
    setIndex(0)
    ref.current?.showModal()
  }
  function close() { ref.current?.close() }
  function next() {
    if (last) close()
    else setIndex(value => storySlideIndex(value, 1, slides.length))
  }
  function previous() { setIndex(value => storySlideIndex(value, -1, slides.length)) }

  return (
    <>
      <button type="button" className="encouragement-open" aria-label="Open For today stories" aria-haspopup="dialog" aria-controls={id} onClick={open} />
      <dialog ref={ref} id={id} className="daily-story-dialog" aria-label="For today" onClick={event => { if (event.target === event.currentTarget) close() }}
        onKeyDown={event => {
          if (event.key === 'ArrowRight') { event.preventDefault(); next() }
          if (event.key === 'ArrowLeft') { event.preventDefault(); previous() }
        }}>
        <div className={`daily-story daily-story--${slide.scene}`}>
          <header className="daily-story-header">
            <p>For today</p>
            <button type="button" className="daily-story-close" aria-label="Close For today" onClick={close} autoFocus><X size={24} aria-hidden="true" /></button>
          </header>
          <nav className="daily-story-progress" aria-label="Story slides">
            {slides.map((item, position) => (
              <button type="button" key={item.id} aria-label={`Slide ${position + 1}: ${item.label}`} aria-current={position === current ? 'step' : undefined}
                className={position <= current ? 'daily-story-seen' : ''} onClick={() => setIndex(position)}><span /></button>
            ))}
          </nav>
          <div className="daily-story-content" aria-live="polite" aria-atomic="true">
            <p className="daily-story-label">{slide.label}</p>
            <h2>{slide.title}</h2>
            <p>{slide.text}</p>
            <button type="button" className="daily-story-tap" aria-label={last ? 'Tap to finish For today' : 'Tap to advance story'} onClick={next} />
          </div>
          <div className="daily-story-navigation">
            <button type="button" aria-label="Previous slide" disabled={current === 0} onClick={previous}><ArrowLeft size={20} aria-hidden="true" />Back</button>
            <p>{current + 1} of {slides.length}</p>
            <button type="button" aria-label={last ? 'Finish For today' : 'Next slide'} onClick={next}>{last ? 'Done' : 'Next'}<ArrowRight size={20} aria-hidden="true" /></button>
          </div>
          <p className="daily-story-footnote">{localDate ? 'Tap a segment or Next. Take your time.' : 'A little encouragement, even without a daily date.'}</p>
        </div>
      </dialog>
    </>
  )
}
