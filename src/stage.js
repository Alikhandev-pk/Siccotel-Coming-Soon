/**
 * Mutable values shared by the GSAP timeline and the render loop.
 * GSAP writes, the scene reads every frame, React never re-renders.
 */
export const HERO = {
  thread: 1, // length of the first thread of light
  curl: 1, // 0 = straight line, 1 = closed ring
  body: 1, // 0 = hairline of light, 1 = full glass tube
  logo: 0, // progress of the glass pass that uncovers the logo
  logoAlpha: 0,
  dock: 1, // 0 = ring centre stage, 1 = eclipse behind the phone
  pull: 1, // camera pull-back
  phone: 1, // light reaching the phone
  travel: -1, // position of the light running along the metal edge, -1 = ambient
  pulse: 0, // surge after a successful sign-up
}
export const INTRO = { ...HERO, thread: 0, curl: 0, body: 0, dock: 0, pull: 0, phone: 0, travel: 0 }
export const stage = { ...HERO }

export const pointer = { x: 0, y: 0 }

export const isPortrait = (w, h) => w / h < 0.95

/** Composition, in units of viewport height with the origin at the centre. */
export function layout(w, h) {
  const a = w / h
  if (isPortrait(w, h)) {
    const r = Math.min(0.36 * a, 0.2)
    return { introR: Math.min(0.36 * a, 0.25), x: -0.02 * a, y: 0.17, r, floor: -0.10 }
  }
  return { introR: 0.27, x: 0.21 * a, y: 0.045, r: Math.min(0.335, 0.2 * a), floor: -9 }
}

/** Width in CSS px of the logo inside the ring. */
export const introLogoWidth = () => layout(innerWidth, innerHeight).introR * innerHeight * 1.12
