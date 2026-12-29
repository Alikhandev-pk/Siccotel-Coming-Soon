import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { stage } from '../stage.js'
import { PHONE, faceGeometry, frameGeometry } from './phoneGeometry.js'
import { faceFrag, metalFrag, phoneVert } from './shaders.js'

const DEG = Math.PI / 180
const REST = { x: -4 * DEG, y: -21 * DEG, z: -10 * DEG }
const MARK_EVERY = 4.8 // seconds between plays of the on-screen logo
const { clamp, smoothstep, lerp } = THREE.MathUtils

function keyGeometry(height, along) {
  const g = new RoundedBoxGeometry(0.026, height, 0.05, 4, 0.012)
  g.setAttribute('along', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(along), 1))
  return g
}

export default function Phone({ rig, field }) {
  const root = useRef()

  const parts = useMemo(() => {
    const shared = {
      uMouse: { value: new THREE.Vector2() }, uTime: { value: 0 }, uLit: { value: 0 }, uTravel: { value: 0 },
      uPulse: { value: 0 }, uSweep: { value: 0 },
    }
    const material = (fragmentShader, extra) =>
      new THREE.ShaderMaterial({ vertexShader: phoneVert, fragmentShader, uniforms: { ...shared, ...extra } })
    return {
      shared,
      frame: frameGeometry(PHONE),
      front: faceGeometry(PHONE),
      power: keyGeometry(0.27, 0.90),
      volume: keyGeometry(0.50, 0.95),
      metal: material(metalFrag),
      face: material(faceFrag, {
        uHalf: { value: new THREE.Vector2(PHONE.w / 2 - PHONE.lip, PHONE.h / 2 - PHONE.lip) },
        uRadius: { value: PHONE.r - PHONE.lip }, uBezel: { value: PHONE.bezel }, uOn: { value: 0 },
        uMarkOpen: { value: 0 }, uMarkFill: { value: 0 }, uMarkShine: { value: 0 },
        uLogoField: { value: field.texture }, uLogoExtent: { value: field.extent },
        uFrame: { value: new THREE.Matrix3() },
      }),
    }
  }, [field])
  useEffect(() => () => Object.values(parts).forEach((p) => p.dispose?.()), [parts])

  useFrame(() => {
    const { t, mouse, phone, px, still } = rig.current
    const g = root.current
    const { phone: e, spin, mark, travel } = stage
    g.visible = e > 0.001
    const live = still ? 0 : spin
    const s = phone.height / PHONE.h

    // Floats 5px, turns about a degree, leans a few degrees towards the pointer.
    g.scale.setScalar(s * lerp(0.86, 1, spin))
    g.position.set(phone.x, phone.y + Math.sin(t * 1.05) * 5 * px * live - (1 - e) * 0.35, lerp(-1.6, 0, spin))
    g.rotation.set(
      REST.x + mouse.y * 4.5 * DEG + Math.sin(t * 0.8) * 0.6 * DEG * live + (1 - spin) * 0.22,
      REST.y + mouse.x * 8 * DEG + Math.sin(t * 0.62 + 1) * 1.3 * DEG * live - (1 - spin) * 1.05,
      REST.z + Math.sin(t * 0.5 + 2) * 0.5 * DEG * live - (1 - spin) * 0.16,
    )
    g.updateMatrixWorld()

    const u = parts.shared
    u.uMouse.value.copy(mouse)
    u.uTime.value = t
    u.uLit.value = e
    u.uPulse.value = stage.pulse
    u.uSweep.value = Math.sin(t * 0.35) * 0.22 + mouse.x * 0.45 - (1 - spin) * 1.6
    u.uTravel.value = travel >= 0 ? 0.62 - travel * 0.72 : 0.62 - smoothstep((t % 6) / 6, 0, 0.62) * 0.72

    const f = parts.face.uniforms
    f.uOn.value = stage.screen
    f.uFrame.value.setFromMatrix4(g.matrixWorld)
    if (mark >= 0) {
      // Intro: starts as an outline, fills once, then a reflection crosses it.
      f.uMarkOpen.value = 1
      f.uMarkFill.value = clamp(mark / 0.75, 0, 1)
      f.uMarkShine.value = clamp((mark - 0.55) / 0.45, 0, 1)
    } else {
      const k = still ? 0 : (t - rig.current.markFrom) % MARK_EVERY
      const at = k - (MARK_EVERY - 1.5)
      f.uMarkOpen.value = clamp(at / 0.6, 0, 1)
      f.uMarkFill.value = clamp((at - 0.32) / 0.6, 0, 1)
      f.uMarkShine.value = clamp((at - 0.8) / 0.6, 0, 1)
    }
  })

  const { w, d } = PHONE
  return (
    <group ref={root}>
      <mesh geometry={parts.frame} material={parts.metal} />
      <mesh geometry={parts.front} material={parts.face} position-z={d / 2 + 0.0004} />
      <mesh geometry={parts.volume} material={parts.metal} position={[w / 2 + 0.001, 0.83, 0]} />
      <mesh geometry={parts.power} material={parts.metal} position={[w / 2 + 0.001, 0.33, 0]} />
    </group>
  )
}
