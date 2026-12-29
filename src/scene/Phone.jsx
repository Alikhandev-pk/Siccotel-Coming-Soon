import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { stage } from '../stage.js'
import { PHONE, faceGeometry, frameGeometry } from './phoneGeometry.js'
import { faceFrag, metalPatch, phoneVert } from './shaders.js'

const DEG = Math.PI / 180
const REST = { x: -4 * DEG, y: -22 * DEG, z: -10 * DEG }
const MARK_EVERY = 6 // seconds between plays of the on-screen logo
const { clamp } = THREE.MathUtils
const EDGE = new THREE.Vector3(PHONE.w / 2, 0.62, 0) // where the opening close-up looks: just above the volume key
const at = new THREE.Vector3()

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

export default function Phone({ rig, field, env }) {
  const root = useRef()

  const parts = useMemo(() => {
    const shared = {
      uMouse: { value: new THREE.Vector2() }, uTime: { value: 0 }, uLit: { value: 0 }, uTheta: { value: 0 },
      uPulse: { value: 0 }, uSweep: { value: 0 }, uGlow: { value: 0 }, uOrigin: { value: new THREE.Vector2() },
    }
    return {
      shared,
      frame: frameGeometry(PHONE),
      front: faceGeometry(PHONE),
      power: new RoundedBoxGeometry(0.036, 0.27, 0.052, 5, 0.013),
      volume: new RoundedBoxGeometry(0.036, 0.50, 0.052, 5, 0.013),
      slotS: new RoundedBoxGeometry(0.006, 0.288, 0.068, 3, 0.003),
      slotL: new RoundedBoxGeometry(0.006, 0.518, 0.068, 3, 0.003),
      metal: titanium(shared, env, '#a3a3ab', 0.20),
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
  }, [field, env])
  useEffect(() => () => Object.values(parts).forEach((p) => p.dispose?.()), [parts])

  useFrame(() => {
    const { t, spot, mouse, phone, px, still } = rig.current
    const g = root.current
    const { phone: e, spin, mark } = stage
    g.visible = e > 0.001
    const live = still ? 0 : spin
    const s = phone.height / PHONE.h
    const near = 1 - spin

    // The opening starts as a close-up of the metal edge and pulls back from there. At rest the
    // phone floats 5px, turns about a degree, and leans a few degrees towards the pointer.
    g.scale.setScalar(s)
    g.rotation.set(
      REST.x + mouse.y * 4.5 * DEG + Math.sin(t * 0.8) * 0.6 * DEG * live + near * 6 * DEG,
      REST.y + mouse.x * 8 * DEG + Math.sin(t * 0.62 + 1) * 1.3 * DEG * live - near * 40 * DEG,
      REST.z + Math.sin(t * 0.5 + 2) * 0.5 * DEG * live - near * 24 * DEG,
    )
    at.copy(EDGE).multiplyScalar(-s * near).applyEuler(g.rotation)
    const pull = 10 * (1 - Math.exp(-near * 1.62)) // distance falls evenly in log scale, like a zoom
    g.position.set(phone.x * spin + at.x, (phone.y + Math.sin(t * 1.05) * 5 * px) * spin + at.y, pull + at.z)
    g.updateMatrixWorld()

    const u = parts.shared
    u.uMouse.value.copy(mouse)
    u.uTime.value = t
    u.uLit.value = e
    // The frame is lit from wherever the light in the orbit is now.
    u.uOrigin.value.set(g.position.x, g.position.y)
    u.uTheta.value = Math.atan2(spot.x - g.position.x, (spot.y - g.position.y) * 2.2) + 0.5
    u.uGlow.value = stage.ringLight * stage.ring
    u.uPulse.value = stage.pulse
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
      const since = k - (MARK_EVERY - 1.9)
      f.uMarkOpen.value = clamp(since / 0.55, 0, 1)
      f.uMarkFill.value = clamp((since - 0.40) / 0.7, 0, 1)
      f.uMarkShine.value = clamp((since - 0.7) / 1.2, 0, 1)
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
