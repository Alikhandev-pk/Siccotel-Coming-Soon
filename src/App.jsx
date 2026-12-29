import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ArrowRight } from 'lucide-react'
import { HERO, INTRO, pointer, stage } from './stage.js'
import Headline from './ui/Headline.jsx'
import Logo from './ui/Logo.jsx'
import NotifyModal from './ui/NotifyModal.jsx'
import useLiquidGlass from './ui/useLiquidGlass.js'

const Scene = lazy(() => import('./scene/Scene.jsx'))

const SEEN = 'hiqo-intro'
const SCENE_TIMEOUT = 8000 // first-ever visit compiles shaders; after this, show the hero without the intro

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

export default function App() {
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [lite, setLite] = useState(detectLite)
  const [playIntro] = useState(() => !still && !lite && !seen.get())
  const [introActive, setIntroActive] = useState(playIntro)
  const [loading, setLoading] = useState(playIntro)
  const [open, setOpen] = useState(false)

  const root = useRef()
  const canvas = useRef()
  const logo = useRef()
  const cta = useRef()
  const headline = useRef()
  const timeline = useRef()
  const started = useRef(false)

  useLiquidGlass(cta, { radius: 999, rim: 24, strength: 58, blur: 2.5 })

  // Set the opening state before first paint, so nothing flashes.
  useLayoutEffect(() => {
    Object.assign(stage, playIntro ? INTRO : HERO)
    if (playIntro) gsap.set(logo.current, { autoAlpha: 0 })
    gsap.set('[data-line]', { yPercent: 118 })
    gsap.set('[data-late]', { y: 22, autoAlpha: 0 })
  }, [playIntro])

  const start = useCallback(() => {
    if (started.current) return
    started.current = true
    setLoading(false)
    const copy = (tl, at) => tl
      .call(() => headline.current.fill(0.35), null, at)
      .to('[data-line]', { yPercent: 0, duration: 1.05, stagger: 0.13, ease: 'expo.out' }, at)
      .to('[data-late]', { y: 0, autoAlpha: 1, duration: 0.9, stagger: 0.12, ease: 'expo.out' }, at + 0.42)

    if (still) {
      headline.current.solid()
      gsap.set('[data-line]', { yPercent: 0 })
      gsap.set('[data-late]', { y: 0, autoAlpha: 1 })
      return
    }

    const tl = gsap.timeline()
    timeline.current = tl
    if (!playIntro) {
      copy(tl, 0.1)
      return
    }

    gsap.set(canvas.current, { opacity: 1 })
    const measure = () => {
      const b = logo.current.getBoundingClientRect()
      Object.assign(stage, { dockX: b.left + b.width / 2, dockY: b.top + b.height / 2, dockW: b.width })
    }

    tl // 0-1  a line of light opens across the dark
      .to(stage, { line: 1, duration: 1.05, ease: 'expo.inOut' }, 0)
      // 1-2  it turns liquid while the logo is drawn close up as a hairline
      .to(stage, { flow: 1, duration: 1.1, ease: 'power2.inOut' }, 0.85)
      .to(stage, { light: 0.34, duration: 0.9, ease: 'power2.inOut' }, 1.5)
      .to(stage, { logo: 1, duration: 0.5, ease: 'power1.out' }, 1.45)
      // 2-3  liquid metal runs through the outline as the camera pulls back
      .to(stage, { near: 0, duration: 1.8, ease: 'power3.inOut' }, 1.45)
      .to(stage, { turn: 0.42, duration: 1.8, ease: 'power3.inOut' }, 1.45)
      .to(stage, { fill: 1, duration: 1.35, ease: 'power2.inOut' }, 1.75)
      .to(stage, { sweep: 0.85, duration: 2.5, ease: 'sine.inOut' }, 1.75)
      // 3-4  the metal logo travels to its place, the phone arrives
      .call(measure, null, 3.3)
      .to(stage, { dock: 1, duration: 1.0, ease: 'expo.inOut' }, 3.35)
      .to(stage, { turn: 0, duration: 0.95, ease: 'power3.inOut' }, 3.35)
      .to(stage, { white: 1, duration: 0.4, ease: 'power2.in' }, 3.95)
      .to(logo.current, { autoAlpha: 1, duration: 0.12, ease: 'none' }, 4.35)
      .set(stage, { logo: 0 }, 4.48)
      .to(stage, { hero: 1, light: 1, duration: 1.4, ease: 'power2.inOut' }, 3.4)
      .to(stage, { phone: 1, duration: 1.75, ease: 'expo.out' }, 3.55)
    // 4-5  headline, tagline, button
    copy(tl, 4.05)
    tl.call(() => { seen.set(); setIntroActive(false) }, null, 4.6)
  }, [playIntro, still])

  const skip = useCallback(() => {
    if (!started.current) start()
    const tl = timeline.current
    if (!tl || tl.progress() === 1) return
    seen.set()
    setIntroActive(false)
    tl.pause()
    // Dip to black and resolve on the finished hero: no fast-forward flicker.
    gsap.to(canvas.current, {
      opacity: 0, duration: 0.2, ease: 'power1.in',
      onComplete: () => {
        tl.kill()
        Object.assign(stage, HERO)
        gsap.set(logo.current, { autoAlpha: 1 })
        const out = gsap.timeline()
        headline.current.fill(0.15)
        out.to(canvas.current, { opacity: 1, duration: 0.8, ease: 'power2.out' }, 0)
        out.to('[data-line]', { yPercent: 0, duration: 0.8, stagger: 0.07, ease: 'expo.out' }, 0)
        out.to('[data-late]', { y: 0, autoAlpha: 1, duration: 0.7, stagger: 0.06, ease: 'expo.out' }, 0.15)
      },
    })
  }, [start])

  const sceneReady = useCallback(() => {
    if (playIntro) start()
    if (!playIntro || still) gsap.to(canvas.current, { opacity: 1, duration: still ? 0 : 1.1, ease: 'power2.out' })
  }, [playIntro, start, still])

  // Only the intro waits for 3D. Otherwise the copy shows at once and the scene fades in behind it.
  useEffect(() => {
    if (lite) sceneReady()
    if (lite || !playIntro) return start()
    const id = setTimeout(() => { if (!started.current) skip() }, SCENE_TIMEOUT)
    return () => clearTimeout(id)
  }, [lite, playIntro, sceneReady, skip, start])

  // Any key or tap skips.
  useEffect(() => {
    if (!introActive) return
    addEventListener('keydown', skip)
    addEventListener('pointerdown', skip)
    return () => { removeEventListener('keydown', skip); removeEventListener('pointerdown', skip) }
  }, [introActive, skip])

  // Parallax target, for mouse and touch.
  useEffect(() => {
    if (still) return
    const move = (e) => {
      pointer.x = (e.clientX / innerWidth) * 2 - 1
      pointer.y = (e.clientY / innerHeight) * 2 - 1
    }
    const rest = (e) => { if (e.type === 'pointerleave' || e.pointerType !== 'mouse') pointer.x = pointer.y = 0 }
    addEventListener('pointermove', move, { passive: true })
    addEventListener('pointerup', rest)
    addEventListener('pointercancel', rest)
    document.documentElement.addEventListener('pointerleave', rest)
    return () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', rest)
      removeEventListener('pointercancel', rest)
      document.documentElement.removeEventListener('pointerleave', rest)
    }
  }, [still])

  const closeModal = useCallback(() => setOpen(false), [])
  // Return focus once the dialog is out of the page and nothing is inert any more.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (wasOpen.current && !open) cta.current?.focus({ preventScroll: true })
    wasOpen.current = open
  }, [open])

  return (
    <main ref={root} className="hero">
      <div ref={canvas} className="absolute inset-0 opacity-0" aria-hidden="true">
        {lite ? (
          <picture>
            <source media="(max-aspect-ratio: 19/20)" srcSet="/hero-portrait.webp" />
            <img src="/hero-landscape.webp" alt="" className="size-full object-cover" />
          </picture>
        ) : (
          <Suspense fallback={null}>
            <Scene still={still} intro={introActive || loading} onReady={sceneReady} onLost={() => setLite(true)} />
          </Suspense>
        )}
      </div>
      {loading && <div className="ember" aria-hidden="true" />}
      <div className="shade" aria-hidden="true" />

      <header className="relative z-10"><Logo ref={logo} className="logo" /></header>

      <div className="copy">
        <Headline api={headline} />
        <div className="after">
          <p data-late className="tagline">A New Era of Smartphones.</p>
          <div data-late>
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

      {introActive && <button type="button" className="skip" onClick={skip}>Skip intro</button>}
      {open && <NotifyModal onClose={closeModal} still={still} />}
    </main>
  )
}
