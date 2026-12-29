import * as THREE from 'three'

/**
 * Concept device, in scene units. Neutral slab proportions only: these are not
 * HIQO product dimensions. Swap in an official model in Phone.jsx when there is one.
 */
export const PHONE = { w: 1.5, h: 3.26, d: 0.15, r: 0.235, lip: 0.030, bezel: 0.026 }

const N = 2.5 // superellipse exponent of the corners
const M = 3.6 // and of the edge profile: flat sides, soft shoulders

/** Points and outward normals around the rounded rectangle, counter-clockwise from the right. */
function outline(w, h, r, steps) {
  const pts = []
  ;[[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], c) => {
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 2)
      const t = c % 2 === 0 ? a : Math.PI / 2 - a
      const x = Math.cos(t) ** (2 / N), y = Math.sin(t) ** (2 / N)
      const nx = x ** (N - 1), ny = y ** (N - 1), l = Math.hypot(nx, ny)
      pts.push({ x: sx * (w / 2 - r + r * x), y: sy * (h / 2 - r + r * y), nx: (sx * nx) / l, ny: (sy * ny) / l })
    }
  })
  return pts
}

/** Metal band with analytic normals. `along` runs 0 to 1 around the perimeter. */
export function frameGeometry({ w, h, d, r, lip }, steps = 56, segs = 32) {
  const ring = outline(w, h, r, steps)
  ring.push(ring[0])
  let total = 0
  const dist = ring.map((p, i) => (total += i ? Math.hypot(p.x - ring[i - 1].x, p.y - ring[i - 1].y) : 0))
  const profile = []
  for (let j = 0; j <= segs; j++) {
    const a = -Math.PI / 2 + (j / segs) * Math.PI
    const x = Math.max(Math.cos(a), 0) ** (2 / M), s = Math.abs(Math.sin(a)) ** (2 / M), sign = Math.sign(Math.sin(a))
    const nr = x ** (M - 1) / lip, nz = s ** (M - 1) / (d / 2), l = Math.hypot(nr, nz)
    profile.push({ inset: lip * (1 - x), z: (d / 2) * s * sign, nr: nr / l, nz: (nz / l) * sign })
  }
  const pos = [], nor = [], along = [], idx = []
  const m = profile.length
  ring.forEach((p, i) => profile.forEach((q) => {
    pos.push(p.x - p.nx * q.inset, p.y - p.ny * q.inset, q.z)
    nor.push(p.nx * q.nr, p.ny * q.nr, q.nz)
    along.push(dist[i] / total)
  }))
  for (let i = 0; i < ring.length - 1; i++)
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j, b = a + m
      idx.push(a, b, b + 1, a, b + 1, a + 1)
    }
  return build(pos, nor, along, idx)
}

/** Flat face with the same corner; its curvature is shaded, not modelled. */
export function faceGeometry({ w, h, r, lip }, steps = 56) {
  const ring = outline(w - lip * 2, h - lip * 2, r - lip, steps)
  const pos = [0, 0, 0], nor = [0, 0, 1], along = [0], idx = []
  ring.forEach((p, i) => {
    pos.push(p.x, p.y, 0)
    nor.push(0, 0, 1)
    along.push(0)
    idx.push(0, i + 1, ((i + 1) % ring.length) + 1)
  })
  return build(pos, nor, along, idx)
}

function build(pos, nor, along, idx) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('along', new THREE.Float32BufferAttribute(along, 1))
  g.setIndex(idx)
  return g
}
