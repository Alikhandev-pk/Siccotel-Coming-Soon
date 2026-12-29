import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { stage } from '../stage.js'
import { PHONE, faceGeometry, frameGeometry } from './phoneGeometry.js'
import { glassFrag, metalFrag, phoneVert } from './shaders.js'

const CORNER = new THREE.Vector3(-PHONE.w / 2 + 0.08, PHONE.h / 2 - 0.08, 0)
const POSE = new THREE.Euler(0.34, 0.60, 0.40)

/**
 * A close-up of one corner. The device never spins or floats: the camera and the
 * light move, the object stays still, and everything past the corner falls into black.
 */
export default function Phone({ rig }) {
  const root = useRef()

  const parts = useMemo(() => {
    const shared = {
      uGlow: { value: new THREE.Vector3() }, uMouse: { value: new THREE.Vector2() },
      uCorner: { value: new THREE.Vector2(CORNER.x, CORNER.y) },
      uTime: { value: 0 }, uLit: { value: 0 }, uTravel: { value: 0 }, uPulse: { value: 0 }, uFloor: { value: -99 },
    }
    const material = (fragmentShader, extra) =>
      new THREE.ShaderMaterial({ vertexShader: phoneVert, fragmentShader, uniforms: { ...shared, ...extra } })
    return {
      shared,
      frame: frameGeometry(PHONE),
      front: faceGeometry(PHONE),
      metal: material(metalFrag),
      glass: material(glassFrag, {
        uHalf: { value: new THREE.Vector2(PHONE.w / 2 - PHONE.lip, PHONE.h / 2 - PHONE.lip) },
        uRadius: { value: PHONE.r - PHONE.lip },
        uFrame: { value: new THREE.Matrix3() },
      }),
    }
  }, [])
  useEffect(() => () => Object.values(parts).forEach((p) => p.dispose?.()), [parts])

  useFrame(() => {
    const { ring, mouse, t, floor } = rig.current
    const g = root.current
    g.visible = stage.phone > 0.001
    const s = ring.z * 1.62
    g.scale.setScalar(s)
    g.rotation.copy(POSE)
    // Pin the corner inside the ring, a little above its centre.
    const corner = CORNER.clone().multiplyScalar(s).applyEuler(POSE)
    g.position.set(ring.x - ring.z * 0.20 - corner.x, ring.y + ring.z * 0.46 - corner.y, -corner.z)
    g.updateMatrixWorld()

    const u = parts.shared
    u.uGlow.value.copy(ring)
    u.uMouse.value.copy(mouse)
    u.uTime.value = t
    u.uFloor.value = floor
    u.uLit.value = stage.phone
    u.uPulse.value = stage.pulse
    // Ambient: one unhurried pass from the lower left edge, over the corner, along the top.
    const loop = (t % 9) / 9
    u.uTravel.value = stage.travel >= 0 ? 0.62 - stage.travel * 0.5 : 0.70 - THREE.MathUtils.smootherstep(loop, 0, 0.8) * 0.62
    parts.glass.uniforms.uFrame.value.setFromMatrix4(g.matrixWorld)
  })

  return (
    <group ref={root}>
      <mesh geometry={parts.frame} material={parts.metal} />
      <mesh geometry={parts.front} material={parts.glass} position-z={PHONE.d / 2 + 0.0004} />
    </group>
  )
}
