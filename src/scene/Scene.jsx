import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { introLogoWidth, isPortrait, layout, motion, pointer, stage } from '../stage.js'
import { createLogoField } from './logoField.js'
import Phone from './Phone.jsx'
import { backdropFrag, fullscreenVert } from './shaders.js'

const STILL_TIME = 7.2 // composed moment, used when motion is reduced
const CAM_Z = 10
const mix = THREE.MathUtils.lerp

/** Settles the rig, draws the phone, then the backdrop around it. */
function Director({ still, onReady }) {
  const { gl, scene, camera, size, invalidate } = useThree()
  const frames = useRef(0)
  const perf = useRef({ sum: 0, n: 0 })
  const compiled = useRef(false)
  const field = useMemo(createLogoField, [])
  const rig = useRef({
    t: STILL_TIME, flow: STILL_TIME, theta: 0, turn: 1.25, markFrom: 0, px: 0.005, still,
    mouse: new THREE.Vector2(), phone: { x: 0, y: 0, height: 1 },
  })

  const fx = useMemo(() => {
    const u = {
      uTime: { value: 0 }, uFlowTime: { value: 0 }, uAspect: { value: 1 }, uPx: { value: 0.001 }, uWaves: { value: 0 }, uRush: { value: 0 },
      uRingLight: { value: 0 }, uBody: { value: 0 }, uPulse: { value: 0 }, uPortrait: { value: 0 }, uPhone: { value: 0 }, uTheta: { value: 0 },
      uRing: { value: new THREE.Vector3(0, 0, 0.3) }, uCentre: { value: new THREE.Vector2() }, uMouse: { value: new THREE.Vector2() },
    }
    const material = new THREE.ShaderMaterial({ vertexShader: fullscreenVert, fragmentShader: backdropFrag, uniforms: u, depthWrite: false })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
    mesh.frustumCulled = false
    const back = new THREE.Scene()
    back.add(mesh)
    return { back, u, cam: new THREE.OrthographicCamera(), dispose: () => { mesh.geometry.dispose(); material.dispose() } }
  }, [field])
  useEffect(() => () => { fx.dispose(); field.texture.dispose() }, [fx, field])

  // Compile off the main thread so the page stays responsive while the scene loads.
  useEffect(() => {
    let live = true
    Promise.allSettled([gl.compileAsync(fx.back, fx.cam), gl.compileAsync(scene, camera)]).then(() => {
      if (!live) return
      compiled.current = true
      invalidate(3)
    })
    return () => { live = false }
  }, [gl, fx, scene, camera, invalidate])

  // Priority -1: the rig settles before the phone reads it.
  useFrame((_, delta) => {
    const r = rig.current
    const dt = motion.paused || still ? 0 : Math.min(delta, 0.05)
    r.t += dt
    r.flow += dt * (1 + stage.rush * 4)
    r.turn += dt * 0.62 // one lap in about ten seconds
    r.theta = r.turn - (1 - stage.travel) * 7.4
    if (stage.mark >= 0) r.markFrom = r.t
    r.mouse.lerp(pointer, 1 - Math.exp(-Math.min(delta, 0.05) * 5))
    const { t, mouse } = r
    const { width, height } = size
    const l = layout(width, height)
    const viewH = 2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    r.px = viewH / height
    r.phone.x = l.x * viewH
    r.phone.y = l.y * viewH
    r.phone.height = l.height * viewH

    // The ring is born inside the letter O of the centred logo.
    const logo = introLogoWidth() / height
    const k = stage.ring
    const u = fx.u
    u.uRing.value.set(
      mix(logo * 0.3725, l.x - mouse.x * 0.008, k),
      mix(logo * 0.0255, l.ringY + mouse.y * 0.008, k),
      mix(logo * 0.095, l.ringR, k),
    )
    u.uBody.value = k
    u.uRingLight.value = stage.ringLight
    u.uCentre.value.set(l.x, l.y)
    u.uTime.value = t
    u.uTheta.value = r.theta
    u.uFlowTime.value = r.flow
    u.uAspect.value = width / height
    u.uWaves.value = stage.waves
    u.uRush.value = stage.rush
    u.uPhone.value = stage.phone
    u.uPulse.value = stage.pulse
    u.uPortrait.value = isPortrait(width, height) ? 1 : 0
    u.uPx.value = 1 / (height * gl.getPixelRatio())
    u.uMouse.value.copy(mouse)
  }, -1)

  useFrame((_, delta) => {
    if (!compiled.current) return

    // Step the resolution down if the device cannot hold the frame rate. Resizing empties the
    // canvas, so it happens right before drawing, never between two frames.
    if (!still && frames.current > 30) {
      const p = perf.current
      p.sum += delta
      if (++p.n === 45) {
        const dpr = gl.getPixelRatio()
        if (p.sum / p.n > 1 / 42 && dpr > 0.85) gl.setPixelRatio(Math.max(0.85, dpr * 0.85))
        p.sum = p.n = 0
      }
    }

    // Phone first: the backdrop then skips every pixel the phone covers.
    gl.autoClear = false
    gl.clear()
    gl.render(scene, camera)
    gl.render(fx.back, fx.cam)
    if (++frames.current === 2) onReady()
  }, 1)

  return <Phone rig={rig} field={field} />
}

export default function Scene({ still, onReady, onLost }) {
  const [dpr] = useState(() => {
    const coarse = window.matchMedia('(pointer: coarse)').matches
    return Math.min(window.devicePixelRatio || 1, coarse ? 1.6 : 1.75)
  })
  return (
    <Canvas
      aria-hidden="true"
      dpr={dpr}
      frameloop={still ? 'demand' : 'always'}
      camera={{ fov: 26, position: [0, 0, CAM_Z], near: 0.5, far: 40 }}
      gl={{ antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.setClearColor('#030303')
        gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost() })
      }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      <Director still={still} onReady={onReady} />
    </Canvas>
  )
}
