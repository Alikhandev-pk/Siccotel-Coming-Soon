import * as THREE from 'three'
import { PHONE } from './phoneGeometry.js'
import { stoneBakeFrag, stoneFrag, stoneVert, fullscreenVert } from './shaders.js'

const { clamp, lerp, smoothstep } = THREE.MathUtils
const THICK = 0.80

const hash = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 58)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}
/** Smooth value noise, -1 to 1. */
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10)
  const u = f(x - i), v = f(y - j), w = f(z - k)
  const row = (b, c) => lerp(hash(i, b, c), hash(i + 1, b, c), u)
  return lerp(lerp(row(j, k), row(j + 1, k), v), lerp(row(j, k + 1), row(j + 1, k + 1), v), w) * 2 - 1
}

// The block is split along these planes: normal and distance from its centre, for a block
// one unit wide either side. Broad, nearly level cuts on top; steep broken ones around it.
const CUTS = [
  [0, 1, 0, 0.43], [0.10, 1, 0.07, 0.445], [-0.13, 1, 0.10, 0.450], [0.05, 1, -0.16, 0.46],
  [-0.30, 1, 0.45, 0.70], [0.36, 1, 0.42, 0.72], [0.02, 1, 0.80, 0.93],
  [0, 0.10, 1, 1.02], [0.42, 0.22, 1, 1.12], [-0.50, 0.16, 1, 1.14], [0.95, 0.35, 1, 1.42], [-1, 0.42, 0.9, 1.40],
  [1, 0.30, 0.15, 1.02], [-1, 0.24, 0.10, 1.03], [1, 0.7, 0.5, 1.20], [-1, 0.75, 0.35, 1.18],
  [0.4, 0.2, -1, 1.10], [-0.5, 0.2, -1, 1.12], [0, 0.2, -1, 1.0], [0, -1, 0, 0.43],
].map(([x, y, z, d]) => ({ n: new THREE.Vector3(x, y, z).normalize(), d: d / Math.hypot(x, y, z) }))

/**
 * A split block of graphite. Its origin is the seat the phone stands on: a small shelf cut
 * square to the phone, so the whole lower edge rests on it.
 */
function blockGeometry(half, depth, up, foot, shift) {
  const around = 340, rows = 140
  const pos = [], idx = [], cavity = []
  const d = new THREE.Vector3()
  for (let j = 0; j <= rows; j++) {
    // Rows run from the middle of the top, outwards, then down the side.
    const v = j / rows
    const out = Math.min(v / 0.62, 1), down = clamp((v - 0.62) / 0.38, 0, 1)
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2
      d.set(Math.cos(a) * out, lerp(0.44, -0.44, down), Math.sin(a) * out)
      // Distance to the nearest cut, slightly rounded where cuts meet.
      let sum = 0
      for (const c of CUTS) sum += Math.max(d.dot(c.n) / c.d, 0) ** 38
      d.multiplyScalar(sum ** (-1 / 38))
      let x = d.x * half + shift, y = d.y * THICK - 0.43 * THICK, z = d.z * depth

      const side = smoothstep(Math.hypot(d.x, d.z), 0.72, 1.0)
      const broad = noise(x * 1.1 + 7, y * 1.6, z * 1.1)
      const ridge = 1 - Math.abs(noise(x * 2.3, y * 3.1 + 4, z * 2.3))
      const chip = noise(x * 5.2, y * 7.5, z * 5.2 + 9)
      const step = Math.round((y + 0.10 * broad) / 0.13) * 0.13 - y // shelves where the rock split in layers
      const seat = 1 - smoothstep(Math.hypot(Math.max(Math.abs(x * foot.x + z * foot.z) - 0.72, 0), Math.max(Math.abs(x * foot.z - z * foot.x) - 0.14, 0)), 0.04, 0.62)
      const rough = 1 - 0.94 * seat
      const push = (0.060 * broad + 0.050 * (ridge * ridge - 0.5) + 0.030 * chip + 0.012 * noise(x * 13, y * 15, z * 13)) * rough
      const flat = Math.hypot(d.x, d.z) || 1
      x += (d.x / flat) * push * side * 1.7
      z += (d.z / flat) * push * side * 1.7
      y += push * (1 - side * 0.6) + step * 0.30 * side * rough
      // The shelf: the plane through the origin, square to the phone.
      if (y > -0.45) y = lerp(y, -(up.x * x + up.z * z) / up.y, seat)
      pos.push(x, y, z)
      cavity.push(clamp(0.62 + 0.55 * broad + 0.5 * (ridge - 0.6), 0, 1) * rough + (1 - rough) * 0.7)
    }
  }
  const m = around + 1
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < around; i++) {
      const a = j * m + i, b = a + m
      idx.push(a, a + 1, b, b, a + 1, b + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('cavity', new THREE.Float32BufferAttribute(cavity, 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  // Close the seam where the last column meets the first.
  const n = g.attributes.normal
  for (let j = 0; j <= rows; j++) {
    const a = j * m, b = a + around
    d.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize()
    n.setXYZ(a, d.x, d.y, d.z)
    n.setXYZ(b, d.x, d.y, d.z)
  }
  return g
}

/** Fine grain of the rock: slope in xy, height in z, mineral flecks in w. Drawn once, on the GPU. */
function bakeGrain(gl) {
  const target = new THREE.WebGLRenderTarget(1024, 1024, {
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    anisotropy: Math.min(4, gl.capabilities.getMaxAnisotropy()), depthBuffer: false,
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: fullscreenVert, fragmentShader: stoneBakeFrag, depthTest: false }))
  quad.frustumCulled = false
  const was = gl.getRenderTarget()
  gl.setRenderTarget(target)
  gl.render(quad, new THREE.OrthographicCamera())
  gl.setRenderTarget(was)
  quad.geometry.dispose()
  quad.material.dispose()
  return target
}

/** pose: the phone's orientation on the stone. centre: the middle of the phone, from the seat. */
export function createStone(gl, pose, centre, narrow) {
  const axes = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(pose))
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(pose)
  const foot = new THREE.Vector3(1, 0, 0).applyQuaternion(pose).setY(0).normalize()
  const grain = bakeGrain(gl)
  const geometry = narrow ? blockGeometry(1.42, 1.12, up, foot, centre.x) : blockGeometry(2.75, 1.30, up, foot, centre.x)
  const uniforms = {
    uGrain: { value: grain.texture }, uCam: { value: new THREE.Vector3() }, uAxes: { value: axes.clone() }, uCentre: { value: centre.clone() },
    uRestAxes: { value: axes }, uRest: { value: centre }, uLift: { value: 0 }, uWave: { value: 1 },
    uHalf: { value: new THREE.Vector2(PHONE.w / 2, PHONE.h / 2) }, uTime: { value: 0 }, uLit: { value: 0 }, uOn: { value: 0 }, uPulse: { value: 0 }, uShine: { value: 0 },
    uWide: { value: narrow ? 1.42 : 2.75 },
  }
  const material = new THREE.ShaderMaterial({ vertexShader: stoneVert, fragmentShader: stoneFrag, uniforms })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.renderOrder = 2 // after the phone, which hides part of it
  return { mesh, uniforms, dispose() { geometry.dispose(); material.dispose(); grain.dispose() } }
}
