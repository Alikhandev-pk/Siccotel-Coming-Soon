import { useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react'
import gsap from 'gsap'
import { CAP, EM, WORDS } from './headlineGlyphs.js'

/**
 * Kinetic headline. Every word is two copies of the same glyph outlines: a permanent
 * hairline, and a solid one seen through an animated SVG clip. The letters never move.
 *
 * The clip opens inside each letter: a slit appears at mid height and widens into a
 * curved wedge, quicker at the letter's sides than at its centre, while the whole
 * thing travels from the first letter to the last.
 */
const SPREAD = 0.5 // share of the sweep spent travelling, the rest is each letter opening
const HALF = CAP / 2
const REACH = HALF * 1.12
const COLS = 10
const LINE_DELAY = 0.12 // portrait: about 90ms between lines
const EVERY = 4.5 // seconds between ambient waves

const TOTAL = WORDS.reduce((sum, w) => sum + w.width, 0) + EM * 0.3 * 2
let acc = 0
/** Letter cells, with their place in the full line. */
const LINES = WORDS.map((word) => {
  const start = acc
  acc += word.width + EM * 0.3
  const L = word.letters
  return {
    ...word,
    start,
    d: L.map((l) => l.d).join(''),
    cells: L.map((l, i) => ({
      from: i ? (L[i - 1].b + l.a) / 2 : l.a - 40,
      to: i < L.length - 1 ? (l.b + L[i + 1].a) / 2 : l.b + 40,
      mid: (l.a + l.b) / 2,
      half: (l.b - l.a) / 2,
    })),
  }
})
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

/** Outline of the opened area of one letter at sweep progress p. */
function opening(cell, place, p) {
  const top = [], bottom = []
  let any = false
  for (let i = 0; i <= COLS; i++) {
    const x = cell.from + ((cell.to - cell.from) * i) / COLS
    const q = smooth((p - place(x) * SPREAD) / (1 - SPREAD))
    if (q > 0) any = true
    const u = Math.min(1, Math.abs(x - cell.mid) / cell.half)
    const lag = 1 + 1.9 * (1 - u ** 1.3)
    const wave = Math.sin(x * 0.0085) * 26 * q * (1 - q) * 4 * 0.5
    const h = q > 0 ? Math.max(REACH * q ** lag, 7) : 0
    top.push([x, HALF - (q >= 1 ? REACH : h + wave)])
    bottom.push([x, HALF + (q >= 1 ? REACH : h - wave)])
  }
  if (!any) return ''
  // Midpoint quadratics give a continuous, liquid contour.
  const curve = (pts) => {
    let s = ''
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, y] = pts[i], [nx, ny] = pts[i + 1]
      s += `Q${x.toFixed(0)} ${y.toFixed(0)} ${((x + nx) / 2).toFixed(0)} ${((y + ny) / 2).toFixed(0)}`
    }
    const e = pts[pts.length - 1]
    return `${s}L${e[0].toFixed(0)} ${e[1].toFixed(0)}`
  }
  bottom.reverse()
  return `M${top[0][0].toFixed(0)} ${top[0][1].toFixed(0)}${curve(top)}L${bottom[0][0].toFixed(0)} ${bottom[0][1].toFixed(0)}${curve(bottom)}Z`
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
      const area = (v) => line.cells.map((c) => opening(c, place, at(v))).join('')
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
        .to(state, { open: 1, duration: 0.75, ease: 'sine.inOut', onUpdate: draw }, 0)
        .to(state, { fill: 1, duration: 0.8, ease: 'sine.inOut', onUpdate: draw }, 0.35)
        .call(settle)
    }
    return {
      hide() { stop(); r.paused = false; gsap.set(root.current, { opacity: 0 }); state.open = 1; state.fill = 0; draw() },
      /** 150ms hairline, 750ms liquid sweep, then the ambient cycle. */
      play() {
        stop()
        state.open = 1
        state.fill = 0
        draw()
        r.intro = gsap.timeline({ onComplete: () => { settle(); ambient() } })
          .fromTo(root.current, { opacity: 0 }, { opacity: 1, duration: 0.15, ease: 'power2.out' }, 0)
          .to(state, { fill: 1, duration: 0.78, ease: 'sine.inOut', onUpdate: draw }, 0.12)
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
    <h1 ref={root} className="headline" aria-label="We’re launching soon">
      {LINES.map((line, n) => (
        <svg key={line.text} viewBox={`0 0 ${line.width} ${CAP}`} style={{ '--w': line.width / EM, '--h': CAP / EM }} aria-hidden="true">
          <clipPath id={`fill-${n}`}><path clipRule="evenodd" d="M0 0" /></clipPath>
          <path className="hair" d={line.d} vectorEffect="non-scaling-stroke" />
          <path className="solid" d={line.d} clipPath={`url(#fill-${n})`} />
        </svg>
      ))}
    </h1>
  )
}
