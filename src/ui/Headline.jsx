import { useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react'
import gsap from 'gsap'
import { CAP, EM, WORDS } from './headlineGlyphs.js'

/**
 * Kinetic headline. Every word is two copies of the same glyph outlines: a permanent
 * hairline, and a solid one seen through an animated SVG clip. The letters never move.
 *
 * The clip is a single continuous liquid shape per line: a tongue that is narrow at its
 * tip, swells behind it, and carries a slow ripple on both banks while it travels.
 */
const SPREAD = 0.55 // share of the sweep spent travelling, the rest is each point swelling
const HALF = CAP / 2
const REACH = HALF * 1.14
const STEP = EM * 0.13
const GAP = 0.33 // word space, em
const LINE_DELAY = 0.12 // portrait: about 90ms between lines
const EVERY = 5 // seconds between ambient waves

const TOTAL = WORDS.reduce((sum, w) => sum + w.width, 0) + EM * GAP * 2
let acc = 0
const LINES = WORDS.map((word) => {
  const start = acc
  acc += word.width + EM * GAP
  const glyphs = (dot) => word.letters.filter((l) => Boolean(l.dot) === dot).map((l) => l.d).join('')
  return { ...word, start, d: glyphs(false), dot: glyphs(true) }
})
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const pt = (x, y) => `${x.toFixed(0)} ${y.toFixed(0)}`

/** The liquid that has entered a line at sweep progress p. */
function tongue(line, place, p) {
  const top = [], bottom = []
  const n = Math.ceil((line.width + 120) / STEP)
  for (let i = 0; i <= n; i++) {
    const x = -60 + ((line.width + 120) * i) / n
    const q = smooth((p - place(x) * SPREAD) / (1 - SPREAD))
    const bell = 4 * q * (1 - q)
    const mid = HALF + HALF * 0.30 * bell * Math.sin(x * 0.0031 + p * 5)
    const h = q >= 1 ? REACH : Math.max(0, REACH * q ** 1.35 + HALF * 0.17 * bell * Math.sin(x * 0.0052 - p * 6))
    top.push([x, mid - h])
    bottom.push([x, mid + h])
    if (q <= 0) break // the tip
  }
  if (top.length < 2) return ''
  // Midpoint quadratics give one unbroken curve.
  const curve = (pts) => {
    let s = ''
    for (let i = 1; i < pts.length - 1; i++) s += `Q${pt(...pts[i])} ${pt((pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2)}`
    return `${s}L${pt(...pts[pts.length - 1])}`
  }
  bottom.reverse()
  return `M${pt(...top[0])}${curve(top)}L${pt(...bottom[0])}${curve(bottom)}Z`
}

export default function Headline({ ref }) {
  const root = useRef()
  const state = useMemo(() => ({ open: 1, fill: 0 }), [])
  const running = useRef({ intro: null, loop: null, paused: false })

  const draw = useMemo(() => () => {
    const el = root.current
    if (!el) return
    const stacked = el.dataset.stacked === '1'
    el.querySelectorAll('clipPath path').forEach((node, n) => {
      const line = LINES[n]
      const place = stacked ? (x) => x / line.width : (x) => (line.start + x) / TOTAL
      const shift = stacked ? n * LINE_DELAY : 0
      const span = stacked ? 1 + LINE_DELAY * 2 : 1
      const at = (v) => v * span - shift
      const area = (v) => tongue(line, place, at(v))
      const box = `M-60 ${HALF - REACH}H${line.width + 60}V${HALF + REACH}H-60Z`
      // Solid, minus what the outline has opened, plus what the fill has reclaimed (even-odd).
      node.setAttribute('d', state.open >= 1 ? area(state.fill) || 'M0 0' : state.open <= 0 ? box : box + area(state.open) + area(state.fill))
    })
  }, [state])

  useLayoutEffect(() => {
    const el = root.current
    const portrait = window.matchMedia('(max-aspect-ratio: 19/20)')
    const sync = () => { el.dataset.stacked = portrait.matches ? '1' : '0'; draw() }
    sync()
    portrait.addEventListener('change', sync)
    const r = running.current
    return () => { portrait.removeEventListener('change', sync); r.intro?.kill(); r.loop?.kill() }
  }, [draw])

  useImperativeHandle(ref, () => {
    const r = running.current
    const stop = () => { r.intro?.kill(); r.loop?.kill() }
    const settle = () => { state.open = 0; state.fill = 0; draw() }
    const ambient = () => {
      r.loop = gsap.timeline({ repeat: -1, repeatDelay: EVERY - 1.15, delay: EVERY - 1.15, paused: r.paused })
        .set(state, { open: 0, fill: 0 })
        .to(state, { open: 1, duration: 0.7, ease: 'sine.inOut', onUpdate: draw }, 0)
        .to(state, { fill: 1, duration: 0.75, ease: 'sine.inOut', onUpdate: draw }, 0.4)
        .call(settle)
    }
    return {
      hide() { stop(); r.paused = false; gsap.set(root.current, { opacity: 0 }); state.open = 1; state.fill = 0; draw() },
      /** Hairline, liquid sweep, solid: 800ms. Then the ambient cycle. */
      play() {
        stop()
        state.open = 1
        state.fill = 0
        draw()
        r.intro = gsap.timeline({ onComplete: () => { settle(); ambient() } })
          .fromTo(root.current, { opacity: 0 }, { opacity: 1, duration: 0.12, ease: 'power2.out' }, 0)
          .to(state, { fill: 1, duration: 0.75, ease: 'sine.inOut', onUpdate: draw }, 0.05)
      },
      solid() { stop(); gsap.set(root.current, { opacity: 1 }); settle() },
      pause(on) {
        r.paused = on
        r.loop?.paused(on)
        if (on && r.loop) { r.loop.pause(0); settle() } // always rest on solid letters
      },
    }
  }, [draw, state])

  return (
    <h1 ref={root} className="headline" aria-label="We’re launching soon.">
      {LINES.map((line, n) => (
        <svg key={line.text} viewBox={`0 0 ${line.width} ${CAP}`} style={{ '--w': line.width / EM, '--h': CAP / EM }} aria-hidden="true">
          <clipPath id={`fill-${n}`}><path clipRule="evenodd" d="M0 0" /></clipPath>
          <path className="hair" d={line.d} vectorEffect="non-scaling-stroke" />
          {line.dot && <path className="hair dot" d={line.dot} vectorEffect="non-scaling-stroke" />}
          <g className="solid" clipPath={`url(#fill-${n})`}>
            <path d={line.d} />
            {line.dot && <path className="dot" d={line.dot} />}
          </g>
        </svg>
      ))}
    </h1>
  )
}
