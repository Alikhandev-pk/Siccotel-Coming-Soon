/**
 * Mutable values shared by the GSAP timeline and the render loop.
 * GSAP writes, the scene reads every frame, React never re-renders.
 */
export const HERO = {
  ring: 1, // 0 = inside the letter O of the centred logo, 1 = eclipse behind the phone
  ringLight: 1,
  waves: 1, // brightness of the liquid background
  rush: 0, // extra speed and light during the opening
  phone: 1, // phone emerging from the dark
  spin: 1, // camera pullback and rotation into the final position
  screen: 1, // display brightness
  travel: 1, // extra turn of the light that runs around the eclipse and the frame
  mark: -1, // on-screen logo: 0 to 1 plays outline to solid, -1 = ambient cycle
  pulse: 0, // surge after a successful sign-up
}
export const INTRO = { ...HERO, ring: 0, ringLight: 0, waves: 0, rush: 1, phone: 0, spin: 0, screen: 0, travel: 0, mark: 0 }
export const stage = { ...HERO }

export const pointer = { x: 0, y: 0 }
export const motion = { paused: false }

export const isPortrait = (w, h) => w / h < 0.95

/** Width in CSS px of the logo while it is centred. */
export const introLogoWidth = () => Math.min(innerWidth * 0.62, innerHeight * 0.85, 640)

/** Composition, in units of viewport height with the origin at the centre. */
export function layout(w, h) {
  const a = w / h
  if (isPortrait(w, h)) {
    const height = Math.min(0.46, a * 1.22)
    return { x: 0, y: 0.150, height, ringY: 0.156, ringR: Math.min(height * 0.42, a * 0.41) }
  }
  return { x: 0, y: 0.052, height: 0.705, ringY: 0.082, ringR: 0.318 }
}
