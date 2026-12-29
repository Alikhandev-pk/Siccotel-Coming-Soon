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
  glow: 1, // red studio light behind the phone and on the stone
  phone: 1, // light on the phone
  spin: 1, // 0 = close view from the side, 1 = pulled back to the hero pose
  lift: 0, // the phone's height above the stone, 1 = out of the picture
  wave: 1, // light running out over the stone from where the phone landed
  screen: 1, // display brightness
  travel: 1, // extra turn of the light that runs along the frame
  mark: -1, // on-screen logo: 0 to 1 plays outline to solid, -1 = ambient cycle
  pulse: 0, // surge after a successful sign-up
}
export const INTRO = {
  ...HERO, trace: 0, glass: 0, liquid: 0, shine: 0, dolly: 0, tunnel: 0, exit: 0,
  glow: 0, phone: 0, spin: 0, lift: 1, wave: 0, screen: 0, travel: 0, mark: 0,
}
export const stage = { ...HERO }

export const pointer = { x: 0, y: 0 }
export const motion = { paused: false }

export const isPortrait = (w, h) => w / h < 0.95

/** Width in CSS px of the logo at the start of the opening. */
export const introLogoWidth = (w = innerWidth, h = innerHeight) => Math.min(w * 0.74, h * 0.95, 860)

/**
 * Composition, in units of viewport height with the origin at the centre: the middle of the
 * phone and its height. The stone is sized from the phone. In portrait both are fitted into
 * the free band between header and headline, given as fractions of the height from the top.
 */
const WITH_STONE = 1.29 // height of phone and stone together, in phone heights
export function layout(w, h, band) {
  const a = w / h
  if (isPortrait(w, h)) {
    const gap = 0.024, free = band.bottom - band.top - gap * 2
    const height = Math.max(0.2, Math.min(0.43, a * 0.88, free / WITH_STONE))
    const top = band.top + gap + Math.max(0, free - height * WITH_STONE) / 2
    return { x: 0, y: 0.5 - top - height / 2, height }
  }
  return { x: 0, y: 0.172, height: 0.525 }
}
