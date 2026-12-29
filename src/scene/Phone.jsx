import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { isPortrait, stage } from '../stage.js'
import { PHONE, faceGeometry, frameGeometry } from './phoneGeometry.js'
import { faceFrag, metalPatch, phoneVert } from './shaders.js'
import { createStone } from './stone.js'

const DEG = Math.PI / 180
const VIEW = 11 * DEG // the camera looks slightly down on the stone
const SINK = 0.012 // the shelf is ground to fit the phone's edge
// How the phone stands: turned to show its keys, tilted eight degrees.
const POSE = new THREE.Quaternion().setFromEuler(new THREE.Euler(-6 * DEG, -21 * DEG, -8 * DEG, 'ZXY'))
const CENTRE = new THREE.Vector3(0, PHONE.h / 2 - SINK, 0).applyQuaternion(POSE) // from the seat on the stone
const MARK_EVERY = 6 // seconds between plays of the on-screen logo
const { clamp } = THREE.MathUtils
const at = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0).applyQuaternion(POSE) // it comes down square to its shelf
const DROP = 4.4 // how far above the stone the fall begins
// Turned away while it falls, square again by the time it lands.
const FALL = POSE.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(10 * DEG, 48 * DEG, 5 * DEG)))
const turn = new THREE.Matrix4()

/** Graphite titanium: a physical metal lit by the baked studio, plus a light that travels round it. */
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

/** The phone and the stone it stands on. Once it has landed they never move against each other; only the view does. */
export default function Phone({ rig, field, env }) {
  const root = useRef()
  const body = useRef()
  const gl = useThree((s) => s.gl)
  const narrow = useThree((s) => isPortrait(s.size.width, s.size.height))
  const stone = useMemo(() => createStone(gl, POSE, CENTRE, narrow), [gl, narrow])
  useEffect(() => () => stone.dispose(), [stone])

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

  useFrame(({ camera }) => {
    const { t, theta, mouse, phone, still } = rig.current
    const g = root.current
    const { phone: lit, spin } = stage
    const { mark } = stage
    g.visible = lit > 0.001
    const live = still ? 0 : spin
    const near = 1 - spin
    const s = phone.height / PHONE.h

    // Moving phone and stone as one is the same shot as moving the camera around them.
    g.scale.setScalar(s)
    g.rotation.set(
      VIEW + mouse.y * 2.6 * DEG + Math.sin(t * 0.43) * 0.6 * DEG * live - near * 5 * DEG,
      mouse.x * 5 * DEG + Math.sin(t * 0.36 + 1) * 2.4 * DEG * live - near * 34 * DEG,
      0,
    )
    at.copy(CENTRE).multiplyScalar(s).applyEuler(g.rotation)
    const pull = 10 * (1 - Math.exp(-near * 0.62) + 0.012 * (1 + Math.sin(t * 0.31)) * live) // distance falls evenly in log scale, like a zoom
    g.position.set(phone.x * spin - at.x, phone.y * spin - at.y - near * 0.05 * phone.height, pull - at.z)
    // The landing: the view gives a little and settles.
    const { lift, wave } = stage
    if (wave > 0 && wave < 1) g.position.y -= 0.011 * phone.height * Math.sin(wave * 14) * (1 - wave) ** 3
    const b = body.current
    b.position.copy(CENTRE).addScaledVector(UP, lift * DROP)
    b.quaternion.copy(POSE).slerp(FALL, THREE.MathUtils.smoothstep(lift, 0.03, 0.85))
    g.updateMatrixWorld()

    const u = parts.shared
    u.uMouse.value.copy(mouse)
    u.uTime.value = t
    u.uLit.value = lit
    u.uOrigin.value.set(g.position.x + at.x, g.position.y + at.y)
    u.uTheta.value = theta
    u.uGlow.value = stage.glow
    u.uPulse.value = stage.pulse
    u.uSweep.value = Math.sin(t * 0.35) * 0.15 + mouse.x * 0.45 + near * 1.4
    parts.metal.envMapRotation.set(mouse.y * 0.18, -mouse.x * 0.30 + Math.sin(t * 0.5) * 0.10 * live, 0)

    const r = stone.uniforms
    r.uCam.value.copy(camera.position)
    g.worldToLocal(r.uCam.value)
    r.uTime.value = t
    r.uLit.value = lit * stage.glow
    r.uOn.value = stage.screen
    r.uPulse.value = stage.pulse
    r.uCentre.value.copy(b.position)
    r.uAxes.value.setFromMatrix4(turn.makeRotationFromQuaternion(b.quaternion))
    r.uLift.value = lift * DROP
    r.uWave.value = wave

    const f = parts.face.uniforms
    f.uOn.value = stage.screen
    f.uFrame.value.setFromMatrix4(body.current.matrixWorld)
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
    r.uShine.value = f.uMarkShine.value
  })

  const { w, d } = PHONE
  return (
    <group ref={root}>
      <primitive object={stone.mesh} dispose={null} />
      <group ref={body} position={CENTRE} quaternion={POSE}>
        <mesh geometry={parts.frame} material={parts.metal} />
        <mesh geometry={parts.front} material={parts.face} position-z={d / 2 + 0.0004} />
        <mesh geometry={parts.slotL} material={parts.slot} position={[w / 2 - 0.0015, 0.83, 0]} />
        <mesh geometry={parts.slotS} material={parts.slot} position={[w / 2 - 0.0015, 0.33, 0]} />
        <mesh geometry={parts.volume} material={parts.metal} position={[w / 2 + 0.003, 0.83, 0]} />
        <mesh geometry={parts.power} material={parts.metal} position={[w / 2 + 0.003, 0.33, 0]} />
      </group>
    </group>
  )
}
