import * as THREE from 'three'
import { stage } from '../stage.js'
import { orbitFrag, orbitVert } from './shaders.js'

const DEG = Math.PI / 180
const { lerp } = THREE.MathUtils

/**
 * A loop of blown glass, radius 1, lying flat. It is a real solid: thick where it turns at
 * either end, slim where it passes the phone.
 */
function loopGeometry(around = 320, section = 36) {
  const pos = [], nor = [], arc = [], idx = []
  const at = (a) => {
    const c = Math.cos(a), s = Math.sin(a)
    const turn = Math.abs(c) ** 4
    return { r: 0.016 + 0.040 * turn + 0.010 * Math.max(s, 0) + 0.005 * Math.max(-c, 0) * turn, flat: lerp(0.55, 0.80, turn) }
  }
  for (let i = 0; i <= around; i++) {
    const a = (i / around) * Math.PI * 2
    const c = Math.cos(a), s = Math.sin(a)
    const { r, flat } = at(a)
    const twist = 0.55 * Math.sin(a * 2 + 0.6) // the section leans as it goes round, like pulled glass
    for (let j = 0; j <= section; j++) {
      const b = (j / section) * Math.PI * 2
      const x = Math.cos(b) * r * flat, y = Math.sin(b) * r
      const nx = Math.cos(b) / flat, ny = Math.sin(b), l = Math.hypot(nx, ny)
      const ct = Math.cos(twist), st = Math.sin(twist)
      const out = x * ct - y * st, up = x * st + y * ct
      const no = (nx * ct - ny * st) / l, nu = (nx * st + ny * ct) / l
      pos.push(c * (1 + out), up, s * (1 + out))
      nor.push(c * no, nu, s * no)
      arc.push(a, b, r)
    }
  }
  const m = section + 1
  for (let i = 0; i < around; i++)
    for (let j = 0; j < section; j++) {
      const a = i * m + j, b = a + m
      idx.push(a, a + 1, b, b, a + 1, b + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('arc', new THREE.Float32BufferAttribute(arc, 3))
  g.setIndex(idx)
  return g
}

/** The glass orbit. Drawn after the phone, over a copy of the picture so far, which it refracts. */
export function createOrbit() {
  const shared = {
    uScene: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uFlow: { value: 0 }, uTheta: { value: 0 },
    uLight: { value: 0 }, uPulse: { value: 0 }, uMouse: { value: new THREE.Vector2() }, uFace: { value: 0 },
  }
  const material = (side, inner) => new THREE.ShaderMaterial({
    vertexShader: orbitVert, fragmentShader: orbitFrag, side, transparent: true, depthWrite: false,
    uniforms: { ...shared, uInner: { value: inner } },
    blending: inner ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  const geometry = loopGeometry()
  const far = new THREE.Mesh(geometry, material(THREE.BackSide, 1))
  const near = new THREE.Mesh(geometry, material(THREE.FrontSide, 0))
  near.renderOrder = 1
  far.renderOrder = 2 // the far wall shines through the near one
  const loop = new THREE.Group()
  loop.add(near, far)
  const scene = new THREE.Scene()
  scene.add(loop)

  let copy = null
  const size = new THREE.Vector2()
  const spot = new THREE.Vector3()

  return {
    scene,
    /**
     * Places the loop. While the camera leaves the tunnel it stands upright and is the tunnel's
     * rim; then it tips over and settles around the phone.
     * Returns the direction, seen from the phone, of the light travelling through the glass.
     */
    update({ t, flow, theta, mouse, layout: l, viewH, hole, still }) {
      const k = stage.ring
      const live = still ? 0 : k
      loop.visible = stage.ringLight > 0
      loop.position.set(l.x * viewH * k, l.ringY * viewH * k, 0)
      loop.scale.setScalar((k > 0 ? hole : hole * 1.02) * viewH)
      loop.rotation.set(
        lerp(90, l.tilt, k) * DEG + (Math.sin(t * 0.46) * 1.5 * DEG + mouse.y * 4 * DEG) * live,
        0,
        l.roll * DEG * k + (Math.sin(t * 0.37 + 1.2) * 1.3 * DEG + mouse.x * 2.5 * DEG) * live,
        'ZXY',
      )
      loop.updateMatrixWorld()
      shared.uTime.value = t
      shared.uFlow.value = flow
      shared.uTheta.value = theta
      shared.uLight.value = stage.ringLight
      shared.uPulse.value = stage.pulse
      shared.uFace.value = 1 - k
      shared.uMouse.value.copy(mouse)
      spot.set(Math.cos(theta), 0, Math.sin(theta)).applyMatrix4(loop.matrixWorld)
      return spot
    },
    render(gl, camera) {
      if (!loop.visible) return
      gl.getDrawingBufferSize(size)
      if (!copy || copy.image.width !== size.x || copy.image.height !== size.y) {
        copy?.dispose()
        copy = new THREE.FramebufferTexture(size.x, size.y)
        copy.minFilter = copy.magFilter = THREE.LinearFilter
        shared.uScene.value = copy
        shared.uRes.value.copy(size)
      }
      gl.copyFramebufferToTexture(copy)
      gl.render(scene, camera)
    },
    dispose() {
      copy?.dispose()
      geometry.dispose()
      near.material.dispose()
      far.material.dispose()
    },
  }
}
