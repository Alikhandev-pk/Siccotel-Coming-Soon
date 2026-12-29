import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { Bell, Pause, Play, RotateCcw } from 'lucide-react'
import { HERO, INTRO, motion, pointer, stage } from './stage.js'
import Headline from './ui/Headline.jsx'
import Logo from './ui/Logo.jsx'
import NotifyModal from './ui/NotifyModal.jsx'
import useLiquidGlass from './ui/useLiquidGlass.js'
import useMagnet from './ui/useMagnet.js'

const SEEN = 'hiqo-intro'
const LAND = 1.62 // seconds into the opening when the phone touches the stone
const SCENE_TIMEOUT = 7000 // a first-ever visit compiles shaders; past this, show the page without the intro

const seen = {
  get: () => { try { return sessionStorage.getItem(SEEN) === '1' } catch { return false } },
  set: () => { try { sessionStorage.setItem(SEEN, '1') } catch { /* private mode */ } },
}

/** The phone comes down from above and touches the stone at the given time: a slight rebound, then light runs out over the rock. */
const touchdown = (tl, at) => tl
  .to(stage, { lift: 0, duration: 0.50, ease: 'power1.in' }, at - 0.50)
  .to(stage, { lift: 0.011, duration: 0.09, ease: 'power2.out' }, at)
  .to(stage, { lift: 0, duration: 0.10, ease: 'power2.in' }, at + 0.09)
  .to(stage, { wave: 1, duration: 0.85, ease: 'sine.out' }, at)
  .to(stage, { pulse: 0.8, duration: 0.07, ease: 'power2.out' }, at)
  .to(stage, { pulse: 0, duration: 0.6, ease: 'sine.out' }, at + 0.07)

/** "lite" swaps the live scene for a still render on devices that would struggle. */
function detectLite() {
  const nav = navigator
  if (nav.connection?.saveData || (nav.deviceMemory && nav.deviceMemory <= 1) || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 2)) return true
  try {
    return !document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true })
  } catch {
    return true
  }
}

const LITE = detectLite()
// Requested as soon as this file runs, not after the first render.
const sceneModule = LITE ? null : import('./scene/Scene.jsx')
const Scene = lazy(() => sceneModule)

export default function App() {
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [lite, setLite] = useState(LITE)
  const [first] = useState(() => !still && !lite && !seen.get())
  const [playing, setPlaying] = useState(first)
  const [open, setOpen] = useState(false)
  const [paused, setPaused] = useState(false)

  const canvas = useRef()
  const logo = useRef()
  const spark = useRef()
  const cta = useRef()
  const gloss = useRef() // the header logo's occasional reflection
  const headline = useRef()
  const timeline = useRef()
  const revealed = useRef(false) // the main timeline has started, or the page is at rest
  const sceneReady = useRef(false)

  useLiquidGlass(cta, { radius: 999, rim: 20, strength: 58, blur: 1.6 })
  useMagnet(cta, !still)

  const hideCopy = () => {
    headline.current.hide()
    gsap.set('[data-late]', { y: 12, autoAlpha: 0 })
  }
  const showLate = (tl, at, duration = 0.42, stagger = 0.06) => tl.to('[data-late]', { y: 0, autoAlpha: 1, duration, stagger, ease: 'power3.out' }, at)

  /** Every so often a reflection crosses the header logo. */
  const glossLoop = useCallback(() => {
    gloss.current?.kill()
    gloss.current = gsap.timeline({ repeat: -1, delay: 3, repeatDelay: 7.5, paused: motion.paused })
      .fromTo('[data-gloss]', { attr: { x: -1900 } }, { attr: { x: 4200 }, duration: 1.1, ease: 'sine.inOut' })
  }, [])
  useEffect(() => () => gloss.current?.kill(), [])

  const revealCopy = useCallback(() => {
    if (revealed.current) return
    revealed.current = true
    if (still) {
      headline.current.solid()
      gsap.set('[data-late]', { y: 0, autoAlpha: 1 })
      return
    }
    headline.current.play()
    showLate(gsap.timeline(), 0.3).call(glossLoop)
  }, [still, glossLoop])

  /**
   * The opening, one continuous camera move in 2.5 seconds: light finds the crystal logo, red
   * fills it, the camera flies through the letter O and a phone comes down onto its stone.
   */
  const play = useCallback(() => {
    revealed.current = true
    timeline.current?.kill()
    gsap.set(canvas.current, { opacity: 1 })
    const tl = gsap.timeline()
    timeline.current = tl
    tl.to(spark.current, { opacity: 0, duration: 0.12, ease: 'power1.in' }, 0)
      // 1  Crystal logo, 0.00-0.40
      .to(stage, { trace: 1, duration: 0.42, ease: 'sine.out' }, 0)
      .to(stage, { glass: 1, duration: 0.34, ease: 'sine.out' }, 0.06)
      // 2  Liquid red, 0.40-0.80
      .to(stage, { liquid: 1, duration: 0.44, ease: 'sine.inOut' }, 0.34)
      .to(stage, { shine: 1, duration: 0.36, ease: 'sine.inOut' }, 0.54)
      // 3  Through the O, 0.80-1.20
      .to(stage, { dolly: 1, duration: 0.46, ease: 'power2.in' }, 0.74)
      .to(stage, { tunnel: 1, duration: 0.70, ease: 'sine.in' }, 0.76)
      .to(stage, { exit: 1, duration: 0.42, ease: 'sine.inOut' }, 1.02)
      // 4  The stone waits. The phone comes down from above, lands, and the landing wakes it.
      .to(stage, { phone: 1, duration: 0.25, ease: 'sine.out' }, 1.02)
      .to(stage, { glow: 1, duration: 0.5, ease: 'sine.out' }, 1.06)
      .to(stage, { travel: 1, duration: 1.1, ease: 'power1.inOut' }, 1.1)
      .to(stage, { spin: 1, duration: 1.3, ease: 'expo.out' }, 1.1)
      .to(stage, { screen: 1, duration: 0.22, ease: 'power2.out' }, LAND + 0.02)
      .to(stage, { mark: 1, duration: 0.75, ease: 'none' }, LAND + 0.03)
      .set(stage, { mark: -1 }, LAND + 0.8)
      .to('.shade', { opacity: 1, duration: 0.4, ease: 'sine.inOut' }, 1.3)
      // 5  Headline, set off by the landing
      .call(() => headline.current.play(), null, LAND + 0.02)
      .to(logo.current, { '--lit': '130%', duration: 0.4, ease: 'sine.inOut' }, 1.7)
      .fromTo('[data-gloss]', { attr: { x: -1900 } }, { attr: { x: 4200 }, duration: 0.5, ease: 'sine.inOut' }, 1.9)
      // 6  Tagline and controls, 2.10-2.50
      .call(() => { seen.set(); setPlaying(false) }, null, 2.08)
    touchdown(tl, LAND)
    showLate(tl, 2.1, 0.3, 0.04)
    tl.call(glossLoop)
    tl.timeScale(1.06) // room for a dropped frame inside the 2.5 seconds
  }, [glossLoop])

  /** Black. Only if the scene is not ready yet does a thread of light wait at the left edge. */
  const opening = useCallback(() => {
    timeline.current?.kill()
    gloss.current?.kill()
    revealed.current = false
    motion.paused = false
    setPaused(false)
    setPlaying(true)
    Object.assign(stage, INTRO)
    hideCopy()
    gsap.set('[data-gloss]', { attr: { x: 4200 } })
    gsap.set(logo.current, { '--lit': '0%' })
    gsap.set(canvas.current, { opacity: 0 })
    gsap.set(spark.current, { opacity: 0 })
    gsap.set('.shade', { opacity: 0 })
    if (sceneReady.current) return play()
    timeline.current = gsap.timeline()
      .set(spark.current, { opacity: 1 })
      .fromTo(spark.current, { scaleX: 0 }, { scaleX: 1, duration: 2.6, ease: 'power2.out' })
  }, [play])

  // Opening state is set before first paint, so nothing flashes.
  useLayoutEffect(() => {
    if (first) return opening()
    Object.assign(stage, HERO)
    hideCopy()
  }, [first, opening])

  const skip = useCallback(() => {
    seen.set()
    setPlaying(false)
    revealed.current = true
    timeline.current?.kill()
    gsap.set('[data-gloss]', { attr: { x: 4200 } })
    gsap.set(spark.current, { opacity: 0 })
    const tl = gsap.timeline()
    timeline.current = tl
    gsap.set('.shade', { opacity: 1 })
    // Dip to black and resolve on the finished page: no fast-forward flicker.
    tl.to(canvas.current, { opacity: 0, duration: 0.12, ease: 'power1.in' })
      .call(() => {
        Object.assign(stage, HERO)
        gsap.to(logo.current, { '--lit': '130%', duration: 0.35, ease: 'sine.inOut' })
        headline.current.play()
      })
      .to(canvas.current, { opacity: 1, duration: 0.45, ease: 'power2.out' }, 0.13)
    showLate(tl, 0.25).call(glossLoop)
  }, [glossLoop])

  const onReady = useCallback(() => {
    sceneReady.current = true
    if (first && !revealed.current) return play()
    if (first) return
    gsap.to(canvas.current, { opacity: 1, duration: still ? 0 : 0.5, ease: 'power2.out' })
    if (still) return
    // Later visits skip the opening but still see the phone land.
    Object.assign(stage, { lift: 1, wave: 0 })
    timeline.current = touchdown(gsap.timeline(), 0.75)
  }, [first, still, play])

  // Only the intro waits for 3D. Otherwise the copy shows at once and the scene fades in behind it.
  useEffect(() => {
    if (lite) {
      timeline.current?.kill()
      gsap.set([canvas.current, '.shade'], { opacity: 1 })
      gsap.set(spark.current, { opacity: 0 })
      gsap.set(logo.current, { '--lit': '130%' })
      setPlaying(false)
    }
    if (lite || !first) return revealCopy()
    const id = setTimeout(() => { if (!revealed.current) skip() }, SCENE_TIMEOUT)
    return () => clearTimeout(id)
  }, [lite, first, revealCopy, skip])

  const togglePause = () => {
    motion.paused = !paused
    headline.current.pause(!paused)
    gloss.current?.paused(!paused)
    setPaused(!paused)
  }

  // Escape, Enter, Space or a tap skips.
  useEffect(() => {
    if (!playing) return
    const key = (e) => { if (['Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault(); skip() } }
    addEventListener('keydown', key)
    addEventListener('pointerdown', skip)
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', skip) }
  }, [playing, skip])

  // The pointer moves the lights, by mouse or touch.
  useEffect(() => {
    if (still) return
    const move = (e) => {
      pointer.x = (e.clientX / innerWidth) * 2 - 1
      pointer.y = (e.clientY / innerHeight) * 2 - 1
    }
    const rest = (e) => { if (e.type === 'pointerleave' || e.pointerType !== 'mouse') pointer.x = pointer.y = 0 }
    const doc = document.documentElement
    addEventListener('pointermove', move, { passive: true })
    addEventListener('pointerup', rest)
    addEventListener('pointercancel', rest)
    doc.addEventListener('pointerleave', rest)
    return () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', rest)
      removeEventListener('pointercancel', rest)
      doc.removeEventListener('pointerleave', rest)
    }
  }, [still])

  const closeModal = useCallback(() => setOpen(false), [])
  // Return focus once the dialog has left the page and nothing is inert any more.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (wasOpen.current && !open) cta.current?.focus({ preventScroll: true })
    wasOpen.current = open
  }, [open])

  return (
    <main className="hero">
      <div ref={canvas} className="absolute inset-0 opacity-0" aria-hidden="true">
        {lite ? (
          <picture>
            <source media="(max-aspect-ratio: 19/20)" srcSet="/hero-portrait.webp" />
            <img src="/hero-landscape.webp" alt="" className="size-full object-cover" />
          </picture>
        ) : (
          <Suspense fallback={null}>
            <Scene still={still} first={first} onReady={onReady} onLost={() => setLite(true)} />
          </Suspense>
        )}
      </div>

      <div className="shade" aria-hidden="true" />
      <div ref={spark} className="spark" aria-hidden="true" />

      <header className="top">
        <Logo ref={logo} className="logo" />
        <div data-late className="actions">
          <button ref={cta} type="button" className="glass cta" onClick={() => setOpen(true)} aria-haspopup="dialog">
            <Bell size={22} strokeWidth={1.9} aria-hidden="true" />
            <span>Notify Me</span>
          </button>
        </div>
      </header>

      <div className="copy">
        <Headline ref={headline} />
        <p data-late className="tagline">A New Era of Smartphones.</p>
      </div>

      {!still && (
        <div data-late className="glass controls" role="group" aria-label="Animation controls">
          {!lite && (
            <button type="button" className="round" onClick={opening} aria-label="Replay animation" title="Replay animation">
              <RotateCcw size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
          <button type="button" className="round" onClick={togglePause} aria-label={paused ? 'Resume motion' : 'Pause motion'} title={paused ? 'Resume motion' : 'Pause motion'}>
            {paused ? <Play size={17} fill="currentColor" strokeWidth={1.5} aria-hidden="true" /> : <Pause size={17} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
          </button>
        </div>
      )}

      {playing && <button type="button" className="skip" onClick={skip}>Skip intro</button>}
      {open && <NotifyModal onClose={closeModal} still={still} />}
    </main>
  )
}
