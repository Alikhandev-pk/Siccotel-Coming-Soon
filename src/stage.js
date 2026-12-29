/**
 * Mutable values shared by the GSAP timeline and the render loop.
 * GSAP writes, the scene reads every frame, React never re-renders.
 * Defaults are the resting hero state.
 */
export const HERO = {
  line: 1, // light line, 0 = unlit, 1 = full width
  flow: 1, // 0 = straight line, 1 = liquid waves
  light: 1, // overall wave brightness
  hero: 1, // hero grading: quiet behind the headline, glow behind the phone
  logo: 0, // 3D logo opacity
  fill: 1, // liquid metal front, 0 = outline only, 1 = solid
  near: 0, // 1 = camera close to the logo
  turn: 0, // three-quarter rotation of the logo
  sweep: 0, // rotation of the studio lights around the metal
  white: 0, // metal resolves to the flat white mark
  dock: 0, // 0 = centre stage, 1 = its place in the header
  dockX: 0, dockY: 0, dockW: 1, // header logo in CSS px
  phone: 1, // phone entrance
  pulse: 0, // surge of light after a successful sign-up
}
export const INTRO = {
  ...HERO, line: 0, flow: 0, hero: 0, fill: 0, near: 1, turn: 1, sweep: -1.5, phone: 0,
}
export const stage = { ...HERO }

export const pointer = { x: 0, y: 0 }

/** Width in CSS px of the logo when it is centred during the intro. */
export const introLogoWidth = () => Math.min(window.innerWidth * 0.66, 760)
