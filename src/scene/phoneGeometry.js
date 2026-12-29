import * as THREE from 'three'

/**
 * Concept device, in scene units. Neutral slab proportions only: these are not
 * HIQO product dimensions. To use an official render, replace <Phone> with a GLB.
 */
export const PHONE = { w: 1.5, h: 3.24, d: 0.155, r: 0.235, bezel: 0.034, lip: 0.022 }

const N = 2.5 // superellipse exponent: softer, continuous corners

/** Points and outward normals around a rounded rectangle, counter-clockwise. */
function outline(w, h, r, steps) {
  const pts = []
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]]
  corners.forEach(([sx, sy], c) => {
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 2)
      const t = c % 2 === 0 ? a : Math.PI / 2 - a
      const x = Math.cos(t) ** (2 / N)
      const y = Math.sin(t) ** (2 / N)
      const nx = x ** (N - 1), ny = y ** (N - 1), l = Math.hypot(nx, ny)
      pts.push({ x: sx * (w / 2 - r + r * x), y: sy * (h / 2 - r + r * y), nx: (sx * nx) / l, ny: (sy * ny) / l })
    }
  })
  return pts
}

/** Metal band: a rounded profile swept around the outline with analytic normals. */
export function frameGeometry({ w, h, d, r, lip }, steps = 28, segs = 18) {
  const ring = outline(w, h, r, steps)
  const profile = []
  for (let j = 0; j <= segs; j++) {
    const a = -Math.PI / 2 + (j / segs) * Math.PI
    const c = Math.cos(a) ** 0.55, s = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.8
    profile.push({ inset: lip * (1 - c), z: (d / 2) * s, nr: Math.cos(a), nz: Math.sin(a) })
  }
  const pos = [], nor = [], idx = []
  const m = profile.length
  for (const p of ring)
    for (const q of profile) {
      pos.push(p.x - p.nx * q.inset, p.y - p.ny * q.inset, q.z)
      nor.push(p.nx * q.nr, p.ny * q.nr, q.nz)
    }
  for (let i = 0; i < ring.length; i++)
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j, b = ((i + 1) % ring.length) * m + j
      idx.push(a, b, b + 1, a, b + 1, a + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

/** Flat face with the same corner shape. */
export function faceGeometry({ w, h, r, lip }, steps = 28) {
  const ring = outline(w - lip * 2, h - lip * 2, r - lip, steps)
  const pos = [0, 0, 0], idx = []
  ring.forEach((p, i) => {
    pos.push(p.x, p.y, 0)
    idx.push(0, i + 1, ((i + 1) % ring.length) + 1)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
