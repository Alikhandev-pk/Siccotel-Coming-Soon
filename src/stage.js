/**
 * Mutable values shared by the GSAP timeline and the render loop.
 * GSAP writes, the scene reads every frame, React never re-renders.
 */
export const HERO = {
  // Opening
  trace: 1, // light tracing the outline of the logo
  glass: 1, // the logo as clear crystal
  liquid: 1, // red light filling it from left to right
  shine: 1, // white reflection crossing the finished mark
  dolly: 1, // camera flight into the letter O
  tunnel: 1, // distance travelled through the glass tunnel
  exit: 1, // the tunnel's end, from a point of light to wider than the screen
  // Shared by the opening and the hero
  ring: 1, // 0 = the camera is passing through the eclipse, 1 = eclipse behind the phone
  ringLight: 1,
  waves: 1, // brightness of the liquid background
  rush: 0, // extra speed and light during the opening
  phone: 1, // phone emerging from the dark
  spin: 1, // 0 = close-up of the metal edge, 1 = pulled back to the hero pose
  screen: 1, // display brightness
  travel: 1, // extra turn of the light that runs around the eclipse and the frame
  mark: -1, // on-screen logo: 0 to 1 plays outline to solid, -1 = ambient cycle
  pulse: 0, // surge after a successful sign-up
}
export const INTRO = {
  ...HERO, trace: 0, glass: 0, liquid: 0, shine: 0, dolly: 0, tunnel: 0, exit: 0,
  ring: 0, ringLight: 0, waves: 0, rush: 1, phone: 0, spin: 0, screen: 0, travel: 0, mark: 0,
}
export const stage = { ...HERO }

export const pointer = { x: 0, y: 0 }
export const motion = { paused: false }

export const isPortrait = (w, h) => w / h < 0.95

/** Width in CSS px of the logo at the start of the opening. */
export const introLogoWidth = (w = innerWidth, h = innerHeight) => Math.min(w * 0.74, h * 0.95, 860)

/** Composition, in units of viewport height with the origin at the centre. */
export function layout(w, h) {
  const a = w / h
  if (isPortrait(w, h)) {
    const height = Math.min(0.46, a * 1.22)
    return { x: 0, y: 0.150, height, ringY: 0.156, ringR: Math.min(height * 0.42, a * 0.41) }
  }
  return { x: 0, y: 0.052, height: 0.705, ringY: 0.082, ringR: 0.318 }
}
