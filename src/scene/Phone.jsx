import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { stage } from '../stage.js'
import { PHONE, faceGeometry, frameGeometry } from './phoneGeometry.js'
import { faceFrag, metalPatch, phoneVert } from './shaders.js'
import { bakeStudio } from './studio.js'

const DEG = Math.PI / 180
const REST = { x: -4 * DEG, y: -22 * DEG, z: -10 * DEG }
const MARK_EVERY = 6 // seconds between plays of the on-screen logo
const { clamp, lerp } = THREE.MathUtils

/** Graphite titanium: a physical metal lit by the baked studio, plus the ring's light. */
function titanium(shared, envMap, color, roughness) {
  const m = new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness, envMap, toneMapped: false })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared)
    shader.vertexShader = metalPatch.vertexHead + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${metalPatch.vertexBody}`)
    shader.fragmentShader = metalPatch.fragmentHead + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${metalPatch.roughness}`)
      .replace('#include <opaque_fragment>', metalPatch.output)
  }
  return m
}

export default function Phone({ rig, field }) {
  const root = useRef()
  const gl = useThree((s) => s.gl)

  const parts = useMemo(() => {
    const shared = {
      uMouse: { value: new THREE.Vector2() }, uTime: { value: 0 }, uLit: { value: 0 }, uTheta: { value: 0 },
      uPulse: { value: 0 }, uSweep: { value: 0 }, uOrigin: { value: new THREE.Vector2() },
    }
    const env = bakeStudio(gl)
    return {
      shared,
      env,
      frame: frameGeometry(PHONE),
      front: faceGeometry(PHONE),
      power: new RoundedBoxGeometry(0.036, 0.27, 0.052, 5, 0.013),
      volume: new RoundedBoxGeometry(0.036, 0.50, 0.052, 5, 0.013),
      slotS: new RoundedBoxGeometry(0.006, 0.288, 0.068, 3, 0.003),
      slotL: new RoundedBoxGeometry(0.006, 0.518, 0.068, 3, 0.003),
      metal: titanium(shared, env.texture, '#77777e', 0.24),
      slot: new THREE.MeshBasicMaterial({ color: '#010101', toneMapped: false }),
      face: new THREE.ShaderMaterial({
        vertexShader: phoneVert,
        fragmentShader: faceFrag,
        uniforms: {
          ...shared,
          uHalf: { value: new THREE.Vector2(PHONE.w / 2 - PHONE.lip, PHONE.h / 2 - PHONE.lip) },
          uRadius: { value: PHONE.r - PHONE.lip }, uBezel: { value: PHONE.bezel }, uOn: { value: 0 },
          uMarkOpen: { value: 0 }, uMarkFill: { value: 0 }, uMarkShine: { value: 0 },
          uLogoField: { value: field.texture }, uLogoExtent: { value: field.extent },
          uFrame: { value: new THREE.Matrix3() },
        },
      }),
    }
  }, [field, gl])
  useEffect(() => () => Object.values(parts).forEach((p) => p.dispose?.()), [parts])

  useFrame(() => {
    const { t, theta, mouse, phone, px, still } = rig.current
    const g = root.current
    const { phone: e, spin, mark } = stage
    g.visible = e > 0.001
    const live = still ? 0 : spin
    const s = phone.height / PHONE.h
    const near = 1 - spin

    // The camera starts close to the frame and pulls back. At rest the phone floats 5px,
    // turns about a degree, and leans a few degrees towards the pointer.
    g.scale.setScalar(s)
    g.position.set(phone.x - near * 0.35, phone.y + Math.sin(t * 1.05) * 5 * px * live - near * 0.55, near * 4.6)
    g.rotation.set(
      REST.x + mouse.y * 4.5 * DEG + Math.sin(t * 0.8) * 0.6 * DEG * live + near * 0.30,
      REST.y + mouse.x * 8 * DEG + Math.sin(t * 0.62 + 1) * 1.3 * DEG * live - near * 0.75,
      REST.z + Math.sin(t * 0.5 + 2) * 0.5 * DEG * live - near * 0.22,
    )
    g.updateMatrixWorld()

    const u = parts.shared
    u.uMouse.value.copy(mouse)
    u.uTime.value = t
    u.uLit.value = e
    u.uTheta.value = theta
    u.uPulse.value = stage.pulse
    u.uOrigin.value.set(g.position.x, g.position.y)
    u.uSweep.value = Math.sin(t * 0.35) * 0.15 + mouse.x * 0.45 + near * 1.4
    parts.metal.envMapRotation.set(mouse.y * 0.18, -mouse.x * 0.30, 0)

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
      const at = k - (MARK_EVERY - 1.9)
      f.uMarkOpen.value = clamp(at / 0.55, 0, 1)
      f.uMarkFill.value = clamp((at - 0.40) / 0.7, 0, 1)
      f.uMarkShine.value = clamp((at - 0.7) / 1.2, 0, 1)
    }
  })

  const { w, d } = PHONE
  return (
    <group ref={root}>
      <mesh geometry={parts.frame} material={parts.metal} />
      <mesh geometry={parts.front} material={parts.face} position-z={d / 2 + 0.0004} />
      <mesh geometry={parts.slotL} material={parts.slot} position={[w / 2 - 0.0015, 0.83, 0]} />
      <mesh geometry={parts.slotS} material={parts.slot} position={[w / 2 - 0.0015, 0.33, 0]} />
      <mesh geometry={parts.volume} material={parts.metal} position={[w / 2 + 0.003, 0.83, 0]} />
      <mesh geometry={parts.power} material={parts.metal} position={[w / 2 + 0.003, 0.33, 0]} />
    </group>
  )
}
