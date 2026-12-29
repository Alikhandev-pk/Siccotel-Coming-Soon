import * as THREE from 'three'
import { LOGO_H, LOGO_PATH, LOGO_W } from '../logo.js'

/** Reads the official outline (absolute M / L / C only) into contours, 1 unit wide, y up. */
export function contours() {
  const px = (v) => v / LOGO_W - 0.5
  const py = (v) => (LOGO_H / 2 - v) / LOGO_W
  const out = []
  let path
  for (const [, cmd, args] of LOGO_PATH.matchAll(/([MLCZ])([^MLCZ]*)/gi)) {
    const n = (args.match(/-?\d*\.?\d+/g) || []).map(Number)
    if (cmd === 'M') {
      path = new THREE.Shape()
      out.push(path)
      path.moveTo(px(n[0]), py(n[1]))
    } else if (cmd === 'L') {
      for (let i = 0; i < n.length; i += 2) path.lineTo(px(n[i]), py(n[i + 1]))
    } else if (cmd === 'C') {
      for (let i = 0; i < n.length; i += 6)
        path.bezierCurveTo(px(n[i]), py(n[i + 1]), px(n[i + 2]), py(n[i + 3]), px(n[i + 4]), py(n[i + 5]))
    }
  }
  return out
}
