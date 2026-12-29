import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { introLogoWidth, layout, pointer, stage } from '../stage.js'
import { createLogoField } from './logoField.js'
import Phone from './Phone.jsx'
import { eclipseFrag, fullscreenVert } from './shaders.js'

const STILL_TIME = 6.4 // composed moment, used when motion is reduced
const CAM_Z = 10
const mix = THREE.MathUtils.lerp

/** Moves the camera and light, draws the eclipse, then the phone over it. */
function Director({ still, onReady }) {
  const { gl, scene, camera, size, setDpr, invalidate } = useThree()
  const frames = useRef(0)
  const perf = useRef({ sum: 0, n: 0 })
  const compiled = useRef(false)
  const field = useMemo(createLogoField, [])
  const rig = useRef({ t: STILL_TIME, ring: new THREE.Vector3(0, 0, 1), mouse: new THREE.Vector2(), floor: -99 })

  const fx = useMemo(() => {
    const u = {
      uTime: { value: 0 }, uAspect: { value: 1 }, uThread: { value: 0 }, uCurl: { value: 0 }, uBody: { value: 0 },
      uLogo: { value: 0 }, uLogoAlpha: { value: 0 }, uLogoWidth: { value: 1 }, uPulse: { value: 0 }, uPx: { value: 0.001 }, uFade: { value: 1 },
      uRing: { value: new THREE.Vector3(0, 0, 0.3) }, uMouse: { value: new THREE.Vector2() },
      uLogoField: { value: field.texture }, uLogoExtent: { value: field.extent },
    }
    const material = new THREE.ShaderMaterial({ vertexShader: fullscreenVert, fragmentShader: eclipseFrag, uniforms: u, depthTest: false, depthWrite: false })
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
    const dt = Math.min(delta, 0.05)
    if (!still) r.t += dt
    r.mouse.lerp(pointer, 1 - Math.exp(-dt * 2.6))
    const { t, mouse } = r
    const l = layout(size.width, size.height)
    const viewH = 2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))

    // Handheld-slow drift, never a spin. The pull-back starts close and low.
    const near = 1 - stage.pull
    const dx = Math.sin(t * 0.17) * 0.05 + mouse.x * 0.10
    const dy = Math.sin(t * 0.13 + 1) * 0.035 - mouse.y * 0.06
    const push = 1 + near * 0.55 + Math.sin(t * 0.11) * 0.006
    camera.position.set(dx + near * 0.55, dy - near * 0.35, CAM_Z / push)
    camera.lookAt(near * 0.25, 0, 0)

    const d = stage.dock
    const x = mix(0, l.x, d), y = mix(0, l.y, d), radius = mix(l.introR, l.r, d)
    // The phone lives in world space; the ring is far behind it, so it shifts less.
    r.ring.set(x * viewH, y * viewH, radius * viewH)
    r.floor = l.floor * viewH
    const u = fx.u
    u.uRing.value.set(x + dx * 0.012, y + dy * 0.012, radius * (1 + near * d * 0.35))
    u.uTime.value = t
    u.uAspect.value = size.width / size.height
    u.uThread.value = stage.thread
    u.uCurl.value = stage.curl
    u.uBody.value = stage.body
    u.uLogo.value = stage.logo
    u.uLogoAlpha.value = stage.logoAlpha
    u.uLogoWidth.value = introLogoWidth() / size.height
    u.uPulse.value = stage.pulse
    u.uPx.value = 1 / (size.height * gl.getPixelRatio())
    u.uMouse.value.copy(mouse)
  }, -1)

  useFrame((_, delta) => {
    if (!compiled.current) return
    gl.autoClear = false
    gl.clear()
    gl.render(fx.back, fx.cam)
    gl.clearDepth()
    gl.render(scene, camera)
    if (++frames.current === 2) onReady()

    // Step the resolution down if the device cannot hold the frame rate.
    if (!still && frames.current > 30) {
      const p = perf.current
      p.sum += delta
      if (++p.n === 45) {
        const dpr = gl.getPixelRatio()
        if (p.sum / p.n > 1 / 42 && dpr > 0.85) setDpr(Math.max(0.85, dpr * 0.85))
        p.sum = p.n = 0
      }
    }
  }, 1)

  return <Phone rig={rig} />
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
        gl.setClearColor('#050505')
        gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost() })
      }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      <Director still={still} onReady={onReady} />
    </Canvas>
  )
}
