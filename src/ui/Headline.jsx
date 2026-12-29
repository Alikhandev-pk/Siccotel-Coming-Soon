import { useLayoutEffect, useRef } from 'react'
import gsap from 'gsap'

const WORDS = ['WE’RE', 'LAUNCHING', 'SOON']
const STEPS = 14

/**
 * The headline as liquid type. Two wet edges, `l` and `r`, travel across the whole
 * line: between them the letters thin to a hairline, outside they are solid, and
 * around each edge the letters bend as if seen through glass.
 * The words never move, so the line stays readable throughout.
 *
 * `api.current` exposes fill() for the entrance and solid() for no motion.
 */
export default function Headline({ api }) {
  const root = useRef()

  useLayoutEffect(() => {
    const el = root.current
    const words = [...el.querySelectorAll('.word')].map((node) => ({
      fill: node.querySelector('.fill'), hair: node.querySelector('.hair'), lens: node.querySelector('.lens'), node,
    }))
    const edge = { l: -0.2, r: 1.2, t: 0 } // in headline widths
    let W = 1

    const measure = () => {
      const base = el.getBoundingClientRect()
      W = base.width || 1
      for (const w of words) {
        const b = w.node.getBoundingClientRect()
        const em = parseFloat(getComputedStyle(w.node).fontSize)
        Object.assign(w, { x: b.left - base.left, y: b.top - base.top, w: b.width, h: b.height, em, last: '' })
      }
    }

    // A closed band between two wavy verticals, in the word's own pixels.
    const band = (w, a, b) => {
      const pad = w.em * 0.2
      const x0 = -pad, x1 = w.w + pad
      const at = (pos, y) => {
        if (!Number.isFinite(pos)) return pos < 0 ? x0 : x1
        const v = (w.y + y) / w.em
        const wave = (0.13 * Math.sin(v * 5.2 + edge.t * 3.1) + 0.06 * Math.sin(v * 11 - edge.t * 4.3) - v * 0.22) * w.em
        return Math.max(x0, Math.min(x1, pos - w.x + wave))
      }
      let there = '', back = ''
      for (let i = 0; i <= STEPS; i++) {
        const y = -pad + ((w.h + pad * 2) * i) / STEPS
        there += `${i ? 'L' : 'M'}${at(a, y).toFixed(1)} ${y.toFixed(1)}`
        back = `L${at(b, y).toFixed(1)} ${y.toFixed(1)}${back}`
      }
      return `${there}${back}Z`
    }

    const draw = () => {
      const l = edge.l * W, r = edge.r * W
      for (const w of words) {
        const g = w.em * 0.11 // half width of the bent zone
        const open = r - l > g * 2
        const fill = open ? band(w, -Infinity, l - g) + band(w, r + g, Infinity) : band(w, -Infinity, Infinity)
        if (fill === w.last) continue
        w.last = fill
        w.fill.style.clipPath = `path("${fill}")`
        w.hair.style.clipPath = open ? `path("${band(w, l + g, r - g)}")` : 'inset(50%)'
        w.lens.style.clipPath = open ? `path("${band(w, l - g, l + g)}${band(w, r - g, r + g)}")` : 'inset(50%)'
      }
    }

    const solid = () => { edge.l = edge.r = 1.2; draw() }
    let loop
    measure()
    draw()

    const ro = new ResizeObserver(() => { measure(); draw() })
    ro.observe(el)
    document.fonts?.ready.then(() => { measure(); draw() })

    api.current = {
      solid,
      /** Letters arrive as hairlines and fill with light, then a pane passes now and then. */
      fill: (delay = 0) => {
        loop?.kill()
        loop = gsap.timeline({ delay, onUpdate: draw })
          .to(edge, { t: '+=2.4', duration: 1.7, ease: 'none' }, 0)
          .fromTo(edge, { l: -0.2 }, { l: 1.2, duration: 1.7, ease: 'power2.inOut' }, 0)
          .add(gsap.timeline({ repeat: -1, repeatDelay: 5, delay: 4 })
            .set(edge, { l: -0.2, r: -0.2 })
            .to(edge, { t: '+=6', duration: 3.6, ease: 'none' }, 0)
            .to(edge, { r: 1.2, duration: 3.0, ease: 'sine.inOut' }, 0)
            .to(edge, { l: 1.2, duration: 3.0, ease: 'sine.inOut' }, 0.6))
      },
    }
    return () => { loop?.kill(); ro.disconnect() }
  }, [api])

  return (
    <h1 ref={root} className="headline" aria-label="We’re launching soon">
      {WORDS.map((word) => (
        <span key={word} className="mask" aria-hidden="true">
          <span data-line className="word">
            <span className="fill">{word}</span>
            <span className="hair">{word}</span>
            <span className="lens"><span>{word}</span></span>
          </span>
        </span>
      ))}
    </h1>
  )
}
