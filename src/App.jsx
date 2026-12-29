import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { Bell, RotateCcw } from 'lucide-react'
import { HERO, INTRO, introLogoWidth, pointer, stage } from './stage.js'
import Logo from './ui/Logo.jsx'
import NotifyModal from './ui/NotifyModal.jsx'
import useLiquidGlass from './ui/useLiquidGlass.js'

const Scene = lazy(() => import('./scene/Scene.jsx'))

const HEADLINE = ['WE’RE', 'LAUNCHING', 'SOON']
const SEEN = 'hiqo-intro'
const SCENE_TIMEOUT = 8000 // a first-ever visit compiles shaders; past this, show the page without the intro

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
  const [first] = useState(() => !still && !lite && !seen.get())
  const [playing, setPlaying] = useState(first)
  const [open, setOpen] = useState(false)

  const canvas = useRef()
  const logo = useRef()
  const cta = useRef()
  const timeline = useRef()
  const revealed = useRef(false) // copy is on screen, or on its way

  useLiquidGlass(cta, { radius: 999, rim: 22, strength: 54, blur: 2.5 })

  const hideCopy = () => {
    gsap.set('[data-line]', { '--reveal': '0%', yPercent: 34 })
    gsap.set('[data-late]', { y: 16, autoAlpha: 0 })
  }
  /** Each line is uncovered by light moving across it, one after the other. */
  const showCopy = (tl, at) => tl
    .to('[data-line]', { '--reveal': '140%', duration: 1.25, stagger: 0.16, ease: 'power2.inOut' }, at)
    .to('[data-line]', { yPercent: 0, duration: 1.3, stagger: 0.16, ease: 'expo.out' }, at)
    .to('[data-late]', { y: 0, autoAlpha: 1, duration: 0.9, stagger: 0.1, ease: 'expo.out' }, at + 0.65)

  const revealCopy = useCallback(() => {
    if (revealed.current) return
    revealed.current = true
    if (still) {
      gsap.set('[data-line]', { '--reveal': '140%', yPercent: 0 })
      gsap.set('[data-late]', { y: 0, autoAlpha: 1 })
    } else showCopy(gsap.timeline(), 0.1)
  }, [still])

  // Opening state is set before first paint, so nothing flashes.
  useLayoutEffect(() => {
    Object.assign(stage, first ? INTRO : HERO)
    if (first) gsap.set(logo.current, { autoAlpha: 0 })
    hideCopy()
  }, [first])

  const play = useCallback(() => {
    timeline.current?.kill()
    revealed.current = true
    setPlaying(true)
    Object.assign(stage, INTRO)
    hideCopy()
    gsap.set(logo.current, { autoAlpha: 0, x: 0, y: 0, scale: 1 })
    gsap.set(canvas.current, { opacity: 1 })

    const centred = () => {
      const b = logo.current.getBoundingClientRect()
      return { x: innerWidth / 2 - b.left - b.width / 2, y: innerHeight / 2 - b.top - b.height / 2, scale: introLogoWidth() / b.width }
    }
    const tl = gsap.timeline()
    timeline.current = tl
    tl // 0-1.5  a thin red light emerges
      .to(stage, { thread: 1, duration: 1.6, ease: 'power2.inOut' }, 0)
      // 1.5-3  the same light curls closed and swells into glass
      .to(stage, { curl: 1, duration: 1.55, ease: 'power3.inOut' }, 1.35)
      .to(stage, { body: 1, duration: 1.45, ease: 'power2.inOut' }, 1.75)
      // 3-4  a pane of glass passes and leaves the logo behind it
      .set(stage, { logoAlpha: 1 }, 2.8)
      .to(stage, { logo: 1, duration: 1.25, ease: 'sine.inOut' }, 2.8)
      // 4-6  the camera pulls back, the logo takes its place, an edge catches the light
      .call(() => { gsap.set(logo.current, { ...centred(), autoAlpha: 1 }) }, null, 4.12)
      .set(stage, { logoAlpha: 0 }, 4.14)
      .to(logo.current, { x: 0, y: 0, scale: 1, duration: 1.25, ease: 'expo.inOut' }, 4.15)
      .to(stage, { dock: 1, duration: 1.7, ease: 'expo.inOut' }, 4.1)
      .to(stage, { pull: 1, duration: 2.5, ease: 'power3.out' }, 4.5)
      .to(stage, { phone: 1, duration: 1.6, ease: 'power2.inOut' }, 4.6)
      .to(stage, { travel: 1, duration: 2.1, ease: 'sine.inOut' }, 4.7)
      .set(stage, { travel: -1 })
    // 6-7  headline
    showCopy(tl, 5.85)
    tl.call(() => { seen.set(); setPlaying(false) }, null, 6.6)
  }, [])

  const skip = useCallback(() => {
    seen.set()
    setPlaying(false)
    revealed.current = true
    timeline.current?.kill()
    const tl = gsap.timeline()
    timeline.current = tl
    // Dip to black and resolve on the finished page: no fast-forward flicker.
    tl.to(canvas.current, { opacity: 0, duration: 0.2, ease: 'power1.in' })
      .call(() => {
        Object.assign(stage, HERO)
        gsap.set(logo.current, { x: 0, y: 0, scale: 1, autoAlpha: 1 })
      })
      .to(canvas.current, { opacity: 1, duration: 0.9, ease: 'power2.out' }, 0.22)
    showCopy(tl, 0.2)
  }, [])

  const onReady = useCallback(() => {
    if (first && !revealed.current) return play()
    if (!first) gsap.to(canvas.current, { opacity: 1, duration: still ? 0 : 1.4, ease: 'power2.out' })
  }, [first, still, play])

  // Only the intro waits for 3D. Otherwise the copy shows at once and the scene fades in beside it.
  useEffect(() => {
    if (lite) {
      gsap.set(canvas.current, { opacity: 1 })
      gsap.set(logo.current, { autoAlpha: 1 })
      setPlaying(false)
    }
    if (lite || !first) return revealCopy()
    const id = setTimeout(() => { if (!revealed.current) skip() }, SCENE_TIMEOUT)
    return () => clearTimeout(id)
  }, [lite, first, revealCopy, skip])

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

      <header className="top">
        <Logo ref={logo} className="logo" />
      </header>

      <div className="copy">
        <h1 className="headline">
          {HEADLINE.map((line) => <span key={line} data-line>{line}{' '}</span>)}
        </h1>
        <p data-late className="tagline">A New Era of Smartphones.</p>
        <div data-late className="action">
          <button ref={cta} type="button" className="glass cta" onClick={() => setOpen(true)} aria-haspopup="dialog">
            <Bell className="bell" size={20} strokeWidth={2} aria-hidden="true" />
            <span>Notify Me</span>
          </button>
        </div>
      </div>

      {!lite && !still && !playing && (
        <button type="button" className="replay" onClick={play} aria-label="Replay intro" title="Replay intro">
          <RotateCcw size={18} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
      {playing && <button type="button" className="skip" onClick={skip}>Skip intro</button>}
      {open && <NotifyModal onClose={closeModal} still={still} />}
    </main>
  )
}
