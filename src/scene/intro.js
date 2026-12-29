import * as THREE from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { introLogoWidth, stage } from '../stage.js'
import { crystalPatch, traceFrag, traceVert, tunnelFrag } from './introShaders.js'
import { contours } from './logoContours.js'
import { fullscreenVert } from './shaders.js'

const DEPTH = 0.075 // thickness of the solid logo, in logo widths
const O = { x: 0.3745, y: 0.0252 } // centre of the counter of the final O
const APPROACH = Math.log(46) // how far the logo grows, in log scale, before the camera is through
const { clamp, lerp, smoothstep } = THREE.MathUtils

function contains(poly, p) {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit
  }
  return hit
}

/** The official outline as a solid. Its counters are real holes the camera can fly through. */
function solidGeometry() {
  const all = contours().map((shape) => ({ shape, pts: shape.getPoints(6) }))
  const solids = []
  for (const c of all) {
    const parent = all.find((o) => o !== c && contains(o.pts, c.pts[0]))
    if (parent) parent.shape.holes.push(c.shape)
    else solids.push(c.shape)
  }
  const raw = new THREE.ExtrudeGeometry(solids, { depth: DEPTH, curveSegments: 14, steps: 1, bevelEnabled: false })
  raw.translate(0, 0, -DEPTH)
  raw.deleteAttribute('uv')
  const smooth = toCreasedNormals(raw, 0.7)
  if (smooth !== raw) raw.dispose()
  return smooth
}

/** Ribbons along every contour, plus the line of light that leads in from the left. */
function traceGeometry() {
  const pos = [], across = [], path = [], idx = []
  const add = (pts, along, start, duration) => {
    const base = pos.length / 3
    pts.forEach((p, i) => {
      const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)]
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1
      for (const side of [-1, 1]) {
        pos.push(p.x, p.y, 0)
        across.push(-dy / l, dx / l)
        path.push(side, along[i], start, duration)
      }
      if (i) {
        const k = base + i * 2
        idx.push(k - 2, k - 1, k, k - 1, k + 1, k)
      }
    })
  }
  let tip = { x: 1, y: 0 }
  for (const shape of contours()) {
    let pts = shape.getPoints(10)
    if (pts[0].distanceTo(pts[pts.length - 1]) < 1e-6) pts.pop()
    const first = pts.reduce((m, p, i) => (p.x < pts[m].x ? i : m), 0)
    pts = [...pts.slice(first), ...pts.slice(0, first), pts[first]]
    if (pts[0].x < tip.x) tip = pts[0]
    let total = 0
    const dist = pts.map((p, i) => (total += i ? p.distanceTo(pts[i - 1]) : 0))
    // Two lights leave the leftmost point and meet on the far side.
    add(pts, dist.map((d) => 1 - Math.abs((2 * d) / total - 1)), 0.20 + 0.34 * (pts[0].x + 0.5), 0.46)
  }
  const lead = Array.from({ length: 24 }, (_, i) => new THREE.Vector2(lerp(-1.5, tip.x, i / 23), tip.y))
  add(lead, lead.map((_, i) => i / 23), -0.12, 0.36)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('across', new THREE.Float32BufferAttribute(across, 2))
  g.setAttribute('path', new THREE.Float32BufferAttribute(path, 4))
  g.setIndex(idx)
  return g
}

/**
 * The opening, up to the moment the camera leaves the letter O. Everything is drawn over the
 * hero scene, which is first seen through the far end of the tunnel.
 */
export function createIntro(field, env) {
  const crystal = {
    uLogoField: { value: field.texture }, uLogoExtent: { value: field.extent }, uGlass: { value: 0 }, uLiquid: { value: 0 },
    uShine: { value: 0 }, uMelt: { value: 0 }, uFlow: { value: 0 }, uTrace: { value: 0 },
  }
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#000', metalness: 0, roughness: 0.05, ior: 1.6, envMap: env, envMapIntensity: 1.6, toneMapped: false,
  })
  glass.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, crystal)
    s.vertexShader = crystalPatch.vertexHead + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${crystalPatch.vertexBody}`)
    s.fragmentShader = crystalPatch.fragmentHead + s.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${crystalPatch.normal}`)
      .replace('#include <opaque_fragment>', crystalPatch.output)
  }
  const line = new THREE.ShaderMaterial({
    vertexShader: traceVert, fragmentShader: traceFrag, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTrace: { value: 0 }, uFade: { value: 1 }, uWidth: { value: 0.014 } },
  })
  const tube = new THREE.ShaderMaterial({
    vertexShader: fullscreenVert, fragmentShader: tunnelFrag, transparent: true, depthTest: false, depthWrite: false,
    uniforms: {
      uAspect: { value: 1 }, uPx: { value: 0.001 }, uTravel: { value: 0 }, uLight: { value: 0 }, uHole: { value: 0 }, uInside: { value: 0 }, uAlpha: { value: 1 },
      uLetter: { value: new THREE.Vector3(0, 0, 1) },
    },
  })

  const logo = new THREE.Group()
  const solid = new THREE.Mesh(solidGeometry(), glass)
  const trace = new THREE.Mesh(traceGeometry(), line)
  const tunnel = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), tube)
  tunnel.frustumCulled = solid.frustumCulled = trace.frustumCulled = false
  // Transparent objects draw last, so the tunnel has its own scene behind the letters.
  const behind = new THREE.Scene()
  behind.add(tunnel)
  const front = new THREE.Scene()
  logo.add(solid, trace)
  front.add(logo)

  return {
    behind,
    front,
    /** True while the hero is completely hidden and need not be drawn. */
    covers: () => stage.exit <= 0,
    active: () => stage.exit < 1,
    update({ width, height, viewH, camZ, dpr, hole, mouse, warm }) {
      const { trace: tr, glass: gl, liquid, shine, dolly, exit } = stage
      const size = (introLogoWidth(width, height) / height) * viewH
      const grow = Math.exp(APPROACH * dolly)
      const aim = 1 - (1 - dolly) ** 3 // the O reaches the middle of the frame early in the flight
      const settle = 1 - smoothstep(tr * 0.4 + liquid * 0.6 + dolly, 0, 1.25)

      // Moving the logo towards a fixed camera is the same shot as flying at the logo.
      logo.position.set(0, 0, camZ * (1 - 1 / grow))
      logo.scale.setScalar(size)
      logo.rotation.set(0.13 * settle - mouse.y * 0.03, -0.40 * settle + mouse.x * 0.04, 0)
      logo.position.x -= (O.x * size * aim) * 1
      logo.position.y -= (O.y * size * aim) * 1
      const keep = (1 - aim) // what is left of the offset must shrink as the view narrows
      logo.position.x += O.x * size * (keep / grow - keep)
      logo.position.y += O.y * size * (keep / grow - keep)
      logo.updateMatrixWorld()

      crystal.uGlass.value = gl
      crystal.uLiquid.value = liquid
      crystal.uShine.value = shine
      crystal.uMelt.value = smoothstep(dolly, 0.04, 0.50)
      crystal.uFlow.value = tr * 0.35 + liquid * 0.4 + dolly * 0.7
      glass.envMapRotation.set(0.25 - tr * 0.3, tr * 1.1 + liquid * 0.8 + dolly * 0.9, 0)
      solid.visible = warm || (gl > 0 && dolly < 0.995)
      trace.visible = warm || (tr > 0 && liquid < 0.99)
      line.uniforms.uTrace.value = tr
      line.uniforms.uFade.value = 1 - smoothstep(liquid, 0.25, 0.95)

      const u = tube.uniforms
      tunnel.visible = warm || dolly > 0.02
      u.uAspect.value = width / height
      u.uPx.value = 1 / (height * dpr)
      u.uTravel.value = stage.tunnel
      u.uLight.value = smoothstep(dolly, 0.05, 0.5)
      u.uInside.value = clamp((dolly - 0.80) / 0.2, 0, 1)
      u.uAlpha.value = 1 - smoothstep(exit, 0.82, 1)
      u.uHole.value = exit > 0 ? hole : -1
      const s = (size / viewH) * grow
      u.uLetter.value.set(O.x * (size / viewH) * keep, O.y * (size / viewH) * keep, s)
    },
    dispose() {
      for (const m of [solid, trace, tunnel]) { m.geometry.dispose(); m.material.dispose() }
    },
  }
}
