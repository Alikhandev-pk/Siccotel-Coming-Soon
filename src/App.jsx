import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ArrowRight, Pause, Play, RotateCcw } from 'lucide-react'
import { HERO, INTRO, introLogoWidth, motion, pointer, stage } from './stage.js'
import Headline from './ui/Headline.jsx'
import Logo from './ui/Logo.jsx'
import NotifyModal from './ui/NotifyModal.jsx'
import useLiquidGlass from './ui/useLiquidGlass.js'
import useMagnet from './ui/useMagnet.js'

const SEEN = 'hiqo-intro'
const SCENE_TIMEOUT = 7000 // a first-ever visit compiles shaders; past this, show the page without the intro

const seen = {
  get: () => { try { return sessionStorage.getItem(SEEN) === '1' } catch { return false } },
  set: () => { try { sessionStorage.setItem(SEEN, '1') } catch { /* private mode */ } },
}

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
  const sweep = useRef()
  const cta = useRef()
  const gloss = useRef() // the header logo's occasional reflection
  const headline = useRef()
  const timeline = useRef()
  const revealed = useRef(false) // the main timeline has started, or the page is at rest
  const opened = useRef(false) // the logo is lit and waiting for the scene
  const sceneReady = useRef(false)

  useLiquidGlass(cta, { radius: 999, rim: 20, strength: 58, blur: 1.6 })
  useMagnet(cta, !still)

  const hideCopy = () => {
    headline.current.hide()
    gsap.set('[data-late]', { y: 12, autoAlpha: 0 })
  }
  const showLate = (tl, at) => tl.to('[data-late]', { y: 0, autoAlpha: 1, duration: 0.42, stagger: 0.06, ease: 'power3.out' }, at)

  /** Every so often a reflection crosses the header logo. */
  const glossLoop = useCallback(() => {
    gloss.current?.kill()
    gloss.current = gsap.timeline({ repeat: -1, delay: 3, repeatDelay: 7.5, paused: motion.paused })
      .fromTo('[data-gloss]', { attr: { x: -1900 } }, { attr: { x: 4200 }, duration: 1.1, ease: 'sine.inOut' })
  }, [])
  useEffect(() => () => gloss.current?.kill(), [])

  const centred = () => {
    gsap.set(logo.current, { x: 0, y: 0, scale: 1 })
    const b = logo.current.getBoundingClientRect()
    return { x: innerWidth / 2 - b.left - b.width / 2, y: innerHeight / 2 - b.top - b.height / 2, scale: introLogoWidth() / b.width }
  }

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

  /** Everything after the logo is lit. Times are seconds since the first light. */
  const main = useCallback(() => {
    if (revealed.current) return
    revealed.current = true
    gsap.killTweensOf('[data-gloss]')
    gsap.set(canvas.current, { opacity: 1 })
    const at = (t) => t - 0.3
    const tl = gsap.timeline()
    timeline.current = tl
    tl // 0.30-0.70  gloss crosses the logo, a ring of liquid glass leaves the letter O
      .fromTo('[data-gloss]', { attr: { x: -1900 } }, { attr: { x: 4200 }, duration: 0.42, ease: 'power2.inOut' }, at(0.3))
      .to(stage, { ringLight: 1, duration: 0.12, ease: 'power2.out' }, at(0.3))
      .to(stage, { ring: 1, duration: 0.6, ease: 'expo.inOut' }, at(0.3))
      // 0.60-1.20  logo to its place, phone out of the dark as the camera pulls back
      .to(logo.current, { x: 0, y: 0, scale: 1, duration: 0.5, ease: 'expo.inOut' }, at(0.52))
      .to(stage, { waves: 1, duration: 0.7, ease: 'power2.out' }, at(0.62))
      .to(stage, { rush: 0, duration: 1.5, ease: 'power2.out' }, at(0.75))
      .to(stage, { phone: 1, duration: 0.5, ease: 'power2.out' }, at(0.6))
      .to(stage, { spin: 1, duration: 0.95, ease: 'power3.out' }, at(0.6))
      // 1.00-1.50  one lap of red light around frame and eclipse, the display wakes
      .to(stage, { travel: 1, duration: 0.95, ease: 'power2.inOut' }, at(0.7))
      .to(stage, { screen: 1, duration: 0.35, ease: 'power2.out' }, at(1.0))
      .to(stage, { mark: 1, duration: 0.85, ease: 'none' }, at(1.15))
      .set(stage, { mark: -1 }, at(2.05))
      // 1.30-2.10  kinetic headline
      .call(() => headline.current.play(), null, at(1.27))
      .call(() => { seen.set(); setPlaying(false) }, null, at(1.75))
    showLate(tl, at(1.8))
    tl.call(glossLoop)
  }, [glossLoop])

  /** 0-0.30  a sharp red light crosses the screen and leaves the logo lit. Needs no WebGL. */
  const opening = useCallback(() => {
    timeline.current?.kill()
    gloss.current?.kill()
    revealed.current = false
    opened.current = false
    motion.paused = false
    setPaused(false)
    setPlaying(true)
    Object.assign(stage, INTRO)
    hideCopy()
    gsap.set(canvas.current, { opacity: 0 })
    gsap.set(logo.current, { ...centred(), autoAlpha: 1, '--lit': '0%' })
    timeline.current = gsap.timeline()
      .fromTo(sweep.current, { xPercent: -72, autoAlpha: 1 }, { xPercent: 100, duration: 0.36, ease: 'sine.inOut' }, 0)
      .to(logo.current, { '--lit': '130%', duration: 0.24, ease: 'none' }, 0.03)
      .set(sweep.current, { autoAlpha: 0 })
      .call(() => {
        opened.current = true
        if (sceneReady.current) return main()
        // Scene still loading: keep light moving over the logo rather than show nothing.
        gsap.fromTo('[data-gloss]', { attr: { x: -1900 } }, { attr: { x: 4200 }, duration: 0.9, repeat: -1, repeatDelay: 0.25, ease: 'power1.inOut' })
      }, null, 0.3)
  }, [main])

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
    gsap.killTweensOf('[data-gloss]')
    gsap.set('[data-gloss]', { attr: { x: 4200 } })
    gsap.set(sweep.current, { autoAlpha: 0 })
    const tl = gsap.timeline()
    timeline.current = tl
    // Dip to black and resolve on the finished page: no fast-forward flicker.
    tl.to([canvas.current, logo.current], { opacity: 0, duration: 0.12, ease: 'power1.in' })
      .call(() => {
        Object.assign(stage, HERO)
        gsap.set(logo.current, { x: 0, y: 0, scale: 1, autoAlpha: 1, '--lit': '130%' })
        headline.current.play()
      })
      .to(canvas.current, { opacity: 1, duration: 0.45, ease: 'power2.out' }, 0.13)
    showLate(tl, 0.25).call(glossLoop)
  }, [glossLoop])

  const onReady = useCallback(() => {
    sceneReady.current = true
    if (opened.current && !revealed.current) return main()
    if (!first) gsap.to(canvas.current, { opacity: 1, duration: still ? 0 : 0.7, ease: 'power2.out' })
  }, [first, still, main])

  // Only the intro waits for 3D. Otherwise the copy shows at once and the scene fades in behind it.
  useEffect(() => {
    if (lite) {
      gsap.killTweensOf('[data-gloss]')
      gsap.set(canvas.current, { opacity: 1 })
      gsap.set(logo.current, { x: 0, y: 0, scale: 1, autoAlpha: 1 })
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
            <Scene still={still} onReady={onReady} onLost={() => setLite(true)} />
          </Suspense>
        )}
      </div>

      <div className="shade" aria-hidden="true" />
      <div ref={sweep} className="sweep" aria-hidden="true" />

      <header className="top"><Logo ref={logo} className="logo" /></header>

      <div className="copy">
        <Headline ref={headline} />
        <div className="after">
          <p data-late className="tagline">A New Era of Smartphones.</p>
          <div data-late className="actions">
            {!still && (
              <>
                {!lite && (
                  <button type="button" className="round" onClick={opening} aria-label="Replay animation" title="Replay animation">
                    <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />
                  </button>
                )}
                <button type="button" className="round" onClick={togglePause} aria-label={paused ? 'Resume motion' : 'Pause motion'} title={paused ? 'Resume motion' : 'Pause motion'}>
                  {paused ? <Play size={14} strokeWidth={2} aria-hidden="true" /> : <Pause size={14} strokeWidth={2} aria-hidden="true" />}
                </button>
              </>
            )}
            <button ref={cta} type="button" className="glass cta" onClick={() => setOpen(true)} aria-haspopup="dialog">
              <span>Notify Me</span>
              <span className="arrow" aria-hidden="true">
                <ArrowRight size={20} strokeWidth={2.25} />
                <ArrowRight size={20} strokeWidth={2.25} />
              </span>
            </button>
          </div>
        </div>
      </div>

      {playing && <button type="button" className="skip" onClick={skip}>Skip intro</button>}
      {open && <NotifyModal onClose={closeModal} still={still} />}
    </main>
  )
}
