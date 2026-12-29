import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { isPortrait, layout, motion, pointer, stage } from '../stage.js'
import { createIntro } from './intro.js'
import { createLogoField } from './logoField.js'
import { createOrbit } from './orbit.js'
import Phone from './Phone.jsx'
import { backdropFrag, fullscreenVert } from './shaders.js'
import { bakeStudio } from './studio.js'

const STILL_TIME = 7.2 // composed moment, used when motion is reduced
const CAM_Z = 10
const mix = THREE.MathUtils.lerp
const FAR_END = 0.012, PASSED = 0.76 // radius of the tunnel's end, in viewport heights
const logMix = (a, b, k) => Math.exp(mix(Math.log(a), Math.log(b), k))

/** Settles the rig, then draws phone, backdrop, glass orbit and, during the opening, what covers them. */
function Director({ still, first, onReady }) {
  const { gl, scene, camera, size, invalidate } = useThree()
  const frames = useRef(0)
  const perf = useRef({ sum: 0, n: 0 })
  const compiled = useRef(false)
  const field = useMemo(createLogoField, [])
  const env = useMemo(() => bakeStudio(gl), [gl])
  const intro = useMemo(() => createIntro(field, env.texture), [field, env])
  const orbit = useMemo(createOrbit, [])
  useEffect(() => () => { intro.dispose(); env.dispose(); orbit.dispose() }, [intro, env, orbit])
  const rig = useRef({
    t: STILL_TIME, flow: STILL_TIME, theta: 0, turn: 1.25, markFrom: 0, px: 0.005, still,
    mouse: new THREE.Vector2(), spot: new THREE.Vector3(), phone: { x: 0, y: 0, height: 1 },
  })

  const fx = useMemo(() => {
    const u = {
      uTime: { value: 0 }, uAspect: { value: 1 }, uGlow: { value: 0 }, uPulse: { value: 0 }, uPortrait: { value: 0 },
      uCentre: { value: new THREE.Vector2() }, uMouse: { value: new THREE.Vector2() },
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
    let later
    const opening = () => [gl.compileAsync(intro.behind, camera), gl.compileAsync(intro.front, camera)]
    Promise.allSettled([gl.compileAsync(fx.back, fx.cam), gl.compileAsync(scene, camera), gl.compileAsync(orbit.scene, camera), ...(first ? opening() : [])]).then(() => {
      if (!live) return
      compiled.current = true
      invalidate(3)
      // Without an opening to play, prepare it quietly for the replay button.
      if (!first && !still) later = setTimeout(opening, 1500)
    })
    return () => { live = false; clearTimeout(later) }
  }, [gl, fx, scene, camera, intro, orbit, first, still, invalidate])

  // Priority -1: the rig settles before the phone reads it.
  useFrame((_, delta) => {
    const r = rig.current
    const dt = motion.paused || still ? 0 : Math.min(delta, 0.05)
    r.t += dt
    r.flow += dt * (1 + stage.rush * 4)
    r.turn += dt * 0.70 // one lap in nine seconds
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

    // The end of the tunnel is a ring of glass. It grows until the camera has passed through,
    // then tips over and becomes the orbit around the phone.
    const radius = stage.ring > 0 ? logMix(PASSED, l.ringR, stage.ring) : logMix(FAR_END, PASSED, stage.exit)
    r.spot.copy(orbit.update({ t, flow: r.flow, theta: r.theta, mouse, layout: l, viewH, hole: radius, still }))
    const u = fx.u
    u.uCentre.value.set(l.x, l.y)
    u.uTime.value = t
    u.uAspect.value = width / height
    u.uGlow.value = stage.glow
    u.uPulse.value = stage.pulse
    u.uPortrait.value = isPortrait(width, height) ? 1 : 0
    u.uMouse.value.copy(mouse)
    if (intro.active() || frames.current < 2)
      intro.update({ width, height, viewH, camZ: CAM_Z, dpr: gl.getPixelRatio(), hole: radius, mouse, warm: frames.current < 2 })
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
    const warm = frames.current < 2 // drawn once, unseen, so nothing uploads mid-shot
    if (warm || !intro.covers()) {
      gl.render(scene, camera)
      gl.render(fx.back, fx.cam)
      orbit.render(gl, camera)
    }
    if ((warm && first) || intro.active()) {
      gl.clearDepth()
      gl.render(intro.behind, camera)
      gl.render(intro.front, camera)
    }
    if (++frames.current === 2) onReady()
  }, 1)

  return <Phone rig={rig} field={field} env={env.texture} />
}

export default function Scene({ still, first, onReady, onLost }) {
  const [dpr] = useState(() => {
    const coarse = window.matchMedia('(pointer: coarse)').matches
    return Math.min(window.devicePixelRatio || 1, coarse ? 1.6 : 1.75)
  })
  return (
    <Canvas
      aria-hidden="true"
      dpr={dpr}
      frameloop={still ? 'demand' : 'always'}
      camera={{ fov: 26, position: [0, 0, CAM_Z], near: 0.08, far: 40 }}
      gl={{ antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.setClearColor('#030303')
        gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost() })
      }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      <Director still={still} first={first} onReady={onReady} />
    </Canvas>
  )
}
