import { useEffect } from 'react'
import gsap from 'gsap'

const REACH = 70 // px around the element where the pull begins
const MAX = 9 // px of travel

/** Draws an element slightly towards a nearby mouse and lets it glide back. */
export default function useMagnet(ref, on) {
  useEffect(() => {
    const el = ref.current
    if (!on || !el || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    const x = gsap.quickTo(el, 'x', { duration: 0.45, ease: 'power3.out' })
    const y = gsap.quickTo(el, 'y', { duration: 0.45, ease: 'power3.out' })
    const clamp = gsap.utils.clamp(-MAX, MAX)
    const home = () => { x(0); y(0) }
    const move = (e) => {
      const b = el.getBoundingClientRect()
      const near = e.clientX > b.left - REACH && e.clientX < b.right + REACH && e.clientY > b.top - REACH && e.clientY < b.bottom + REACH
      if (!near || el.closest('[inert]')) return home()
      const dx = e.clientX - (b.left + b.width / 2 - gsap.getProperty(el, 'x')), dy = e.clientY - (b.top + b.height / 2 - gsap.getProperty(el, 'y'))
      x(clamp(dx * 0.14))
      y(clamp(dy * 0.22))
    }
    const root = document.documentElement
    addEventListener('pointermove', move, { passive: true })
    root.addEventListener('pointerleave', home)
    return () => { removeEventListener('pointermove', move); root.removeEventListener('pointerleave', home) }
  }, [ref, on])
}
