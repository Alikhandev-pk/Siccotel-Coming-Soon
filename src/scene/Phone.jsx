import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { pointer, stage } from '../stage.js'
import { PHONE, faceGeometry, frameGeometry } from './phoneGeometry.js'
import { faceFrag, faceVert } from './shaders.js'
import { bakeStudio } from './studio.js'

const STUDIO = [
  ['#ff0015', 16, 3.2, 12, [-7, 0, -3]],
  ['#ff0015', 13, 2.4, 12, [7, 1, -3.5]],
  ['#ff0015', 7, 10, 2, [0, -7, -1]],
  ['#ffffff', 11, 1.5, 10, [-6, 1, 3]],
  ['#ffffff', 9, 0.9, 10, [6, 0, 4.5]],
  ['#ffffff', 8, 8, 1.4, [0, 7, 2.5]],
  ['#ff0015', 5, 1.6, 10, [5, 0, 6.5]],
]

/** Where the phone rests, per viewport shape. */
export function phonePose(aspect, viewH) {
  const viewW = viewH * aspect
  if (aspect < 0.95) {
    const scale = Math.min((viewH * 0.58) / PHONE.h, (viewW * 0.60) / PHONE.w)
    return { x: viewW * 0.05, y: viewH * 0.165, scale, rx: -0.10, ry: -0.42, rz: -0.17 }
  }
  // Centred and large, its lower edge sinking into the shadow the headline stands on.
  const scale = Math.min((viewH * 0.88) / PHONE.h, (viewW * 0.42) / PHONE.w)
  return { x: 0, y: viewH * 0.035, scale, rx: -0.10, ry: -0.44, rz: -0.19 }
}

export default function Phone({ field, clock, still }) {
  const root = useRef()
  const { gl, camera, size } = useThree()
  const eased = useRef({ x: 0, y: 0 })

  const parts = useMemo(() => {
    const env = bakeStudio(gl, STUDIO)
    const metal = new THREE.MeshPhysicalMaterial({
      color: '#55555b', metalness: 1, roughness: 0.27, clearcoat: 0.5, clearcoatRoughness: 0.18, envMap: env.texture, envMapIntensity: 1.15,
    })
    const seam = new THREE.MeshStandardMaterial({ color: '#0b0b0c', metalness: 0.3, roughness: 0.6, envMap: env.texture, envMapIntensity: 0.5 })
    const back = new THREE.MeshPhysicalMaterial({ color: '#0a0a0b', metalness: 0.2, roughness: 0.3, envMap: env.texture })
    const face = new THREE.ShaderMaterial({
      vertexShader: faceVert,
      fragmentShader: faceFrag,
      uniforms: {
        uHalf: { value: new THREE.Vector2(PHONE.w / 2 - PHONE.lip, PHONE.h / 2 - PHONE.lip) },
        uRadius: { value: PHONE.r - PHONE.lip },
        uBezel: { value: PHONE.bezel },
        uTime: { value: 0 }, uOn: { value: 0 }, uPulse: { value: 0 }, uSweep: { value: 0 },
        uLogoField: { value: field.texture },
        uLogoExtent: { value: field.extent },
      },
    })
    return {
      env, metal, seam, back, face,
      frame: frameGeometry(PHONE),
      front: faceGeometry(PHONE),
      key: new RoundedBoxGeometry(0.03, 1, 0.055, 4, 0.0135),
      band: new THREE.BoxGeometry(0.004, 0.014, PHONE.d * 0.93),
    }
  }, [gl, field])

  useEffect(() => () => Object.values(parts).forEach((p) => p.dispose()), [parts])

  useFrame((_, dt) => {
    const t = clock.current
    const viewH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const pose = phonePose(size.width / size.height, viewH)
    const k = 1 - Math.exp(-dt * 3.2)
    eased.current.x += (pointer.x - eased.current.x) * k
    eased.current.y += (pointer.y - eased.current.y) * k
    const { x: px, y: py } = eased.current
    const e = stage.phone
    const float = still ? 0 : e
    const g = root.current

    g.visible = e > 0.001
    g.scale.setScalar(pose.scale * (0.8 + 0.2 * e))
    g.position.set(
      pose.x + px * 0.05,
      pose.y + Math.sin(t * 0.7) * 0.035 * float - (1 - e) * 0.55,
      -(1 - e) * 2.2,
    )
    g.rotation.set(
      pose.rx + py * 0.10 + Math.sin(t * 0.52) * 0.018 * float,
      pose.ry + px * 0.20 + Math.sin(t * 0.43 + 1) * 0.045 * float - (1 - e) * 0.95,
      pose.rz + Math.sin(t * 0.37 + 2) * 0.012 * float - (1 - e) * 0.12,
    )

    const u = parts.face.uniforms
    u.uTime.value = t
    u.uOn.value = THREE.MathUtils.smoothstep(e, 0.35, 1)
    u.uPulse.value = stage.pulse
    u.uSweep.value = Math.sin(t * 0.28) * 1.5 + px * 1.6
    parts.metal.envMapIntensity = 1.15 * THREE.MathUtils.smoothstep(e, 0, 0.5) * (1 + stage.pulse * 0.5)
  })

  const { w, h, d } = PHONE
  return (
    <group ref={root}>
      <mesh geometry={parts.frame} material={parts.metal} />
      <mesh geometry={parts.front} material={parts.face} position-z={d / 2 + 0.0005} />
      <mesh geometry={parts.front} material={parts.back} position-z={-d / 2 - 0.0005} rotation-y={Math.PI} />
      {/* Power and volume */}
      <mesh geometry={parts.key} material={parts.metal} position={[w / 2, 0.42, 0]} scale-y={0.26} />
      <mesh geometry={parts.key} material={parts.metal} position={[w / 2, 0.86, 0]} scale-y={0.46} />
      {/* Antenna breaks */}
      {[-1, 1].flatMap((sx) => [-1, 1].map((sy) => (
        <mesh key={`${sx}${sy}`} geometry={parts.band} material={parts.seam} position={[sx * (w / 2 - 0.0012), sy * (h / 2 - 0.34), 0]} />
      )))}
    </group>
  )
}
