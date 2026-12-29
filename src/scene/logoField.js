import * as THREE from 'three'
import { contours } from './logoContours.js'
import { LOGO_H, LOGO_PATH, LOGO_W } from '../logo.js'

const W = 512
const MARGIN = 0.16 // in logo widths
const INF = 1e20

function edt1d(f, d, v, z, n) {
  let k = 0
  v[0] = 0
  z[0] = -INF
  z[1] = INF
  for (let q = 1; q < n; q++) {
    let s
    do {
      const r = v[k]
      s = (f[q] - f[r] + q * q - r * r) / (2 * (q - r))
    } while (s <= z[k] && --k > -1)
    v[++k] = q
    z[k] = s
    z[k + 1] = INF
  }
  for (let q = 0, i = 0; q < n; q++) {
    while (z[i + 1] < q) i++
    d[q] = (q - v[i]) ** 2 + f[v[i]]
  }
}

function edt(grid, w, h) {
  const n = Math.max(w, h)
  const f = new Float64Array(n), d = new Float64Array(n), z = new Float64Array(n + 1), v = new Int32Array(n)
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x]
    edt1d(f, d, v, z, h)
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y]
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = grid[y * w + x]
    edt1d(f, d, v, z, w)
    for (let x = 0; x < w; x++) grid[y * w + x] = d[x]
  }
}

/** Replaces values near the outline with exact distances to the vector, so it stays smooth when magnified. */
function refineEdge(field, H, inner) {
  const R = 10
  const near = new Float32Array(W * H).fill(INF)
  for (const shape of contours()) {
    const pts = shape.getPoints(14).map((p) => [p.x * inner + W / 2, H / 2 - p.y * inner])
    pts.push(pts[0])
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i]
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy
      if (len === 0) continue
      const x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + R)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + R))
      for (let y = Math.max(0, Math.floor(Math.min(ay, by) - R)); y <= y1; y++)
        for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - R)); x <= x1; x++) {
          const px = x + 0.5 - ax, py = y + 0.5 - ay
          const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len))
          const d = Math.hypot(px - t * dx, py - t * dy)
          const k = y * W + x
          if (d < near[k]) near[k] = d
        }
    }
  }
  for (let i = 0; i < W * H; i++) if (near[i] < R - 1) field[i] = (Math.sign(field[i]) * near[i]) / inner
}

/** Signed distance field of the official logo. Units: logo widths, negative inside. */
export function createLogoField() {
  const inner = W / (1 + MARGIN * 2)
  const H = Math.round(inner * (LOGO_H / LOGO_W + MARGIN * 2))
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.translate(inner * MARGIN, inner * MARGIN)
  ctx.scale(inner / LOGO_W, inner / LOGO_W)
  ctx.fill(new Path2D(LOGO_PATH), 'evenodd')
  const { data } = ctx.getImageData(0, 0, W, H)

  const outer = new Float64Array(W * H)
  const inside = new Float64Array(W * H)
  for (let i = 0; i < W * H; i++) {
    const a = data[i * 4 + 3] / 255
    const e = 0.5 - a
    outer[i] = a === 1 ? 0 : a === 0 ? INF : Math.max(0, e) ** 2
    inside[i] = a === 0 ? 0 : a === 1 ? INF : Math.max(0, -e) ** 2
  }
  edt(outer, W, H)
  edt(inside, W, H)

  const field = new Float32Array(W * H)
  for (let i = 0; i < W * H; i++) field[i] = (Math.sqrt(outer[i]) - Math.sqrt(inside[i])) / inner
  refineEdge(field, H, inner)

  const out = new Uint16Array(W * H)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      out[(H - 1 - y) * W + x] = THREE.DataUtils.toHalfFloat(field[i])
    }
  const texture = new THREE.DataTexture(out, W, H, THREE.RedFormat, THREE.HalfFloatType)
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  // Half extents of the field, in logo widths.
  return { texture, extent: new THREE.Vector2(0.5 + MARGIN, (H / inner) / 2) }
}
