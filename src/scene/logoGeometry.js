import * as THREE from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { LOGO_H, LOGO_PATH, LOGO_W } from '../logo.js'

export const LOGO_DEPTH = 0.075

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

function contains(poly, p) {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit
  }
  return hit
}

/** The official logo as a solid with softened edges. */
export function logoGeometry() {
  const all = contours().map((shape) => ({ shape, pts: shape.getPoints(6) }))
  const solids = []
  for (const c of all) {
    const parent = all.find((o) => o !== c && contains(o.pts, c.pts[0]))
    if (parent) parent.shape.holes.push(c.shape)
    else solids.push(c.shape)
  }
  const bevel = 0.0055
  const raw = new THREE.ExtrudeGeometry(solids, {
    depth: LOGO_DEPTH - bevel * 2, curveSegments: 9, steps: 1,
    bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4,
  })
  raw.translate(0, 0, bevel - LOGO_DEPTH / 2)
  raw.deleteAttribute('uv')
  const smooth = toCreasedNormals(raw, 0.6)
  if (smooth !== raw) raw.dispose()
  return smooth
}
