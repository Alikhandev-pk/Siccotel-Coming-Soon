import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { stage } from '../stage.js'
import { createLogoField } from './logoField.js'
import Logo3D from './Logo3D.jsx'
import Phone, { phonePose } from './Phone.jsx'
import { compositeFrag, fullscreenVert, wavesFrag } from './shaders.js'

const STILL_TIME = 7.5 // a flattering moment, used when motion is reduced

function quad(fragmentShader, uniforms) {
  const material = new THREE.ShaderMaterial({ vertexShader: fullscreenVert, fragmentShader, uniforms, depthTest: false, depthWrite: false })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false
  const scene = new THREE.Scene()
  scene.add(mesh)
  return { scene, u: uniforms, dispose: () => { mesh.geometry.dispose(); material.dispose() } }
}

/** Renders waves (small buffer), composite (full), then the phone on top. */
function Director({ still, intro, onReady }) {
  const { gl, scene, camera, size, setDpr, invalidate } = useThree()
  const clock = useRef(STILL_TIME)
  const frames = useRef(0)
  const perf = useRef({ sum: 0, n: 0 })
  const field = useMemo(createLogoField, [])

  const fx = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false })
    const waves = quad(wavesFrag, {
      uTime: { value: 0 }, uLine: { value: 0 }, uFlow: { value: 0 }, uAspect: { value: 1 }, uPulse: { value: 0 },
    })
    const composite = quad(compositeFrag, {
      uWaves: { value: target.texture }, uRes: { value: new THREE.Vector2(1, 1) }, uGlow: { value: new THREE.Vector2(0.5, 0.5) },
      uTime: { value: 0 }, uLight: { value: 1 }, uHero: { value: 0 }, uPhone: { value: 0 }, uPulse: { value: 0 }, uPortrait: { value: 0 },
    })
    return { target, waves, composite, cam: new THREE.OrthographicCamera() }
  }, [field])

  useEffect(() => () => {
    fx.target.dispose(); fx.waves.dispose(); fx.composite.dispose(); field.texture.dispose()
  }, [fx, field])

  useEffect(() => {
    // Half resolution is ample for soft light, capped so 4K screens stay cheap.
    const s = Math.min(0.6, 900 / Math.max(size.width, size.height))
    fx.target.setSize(Math.ceil(size.width * s), Math.ceil(size.height * s))
    invalidate()
  }, [fx, size, invalidate])

  // Compile shaders off the main thread so the page stays responsive while the scene loads.
  const compiled = useRef(false)
  useEffect(() => {
    let live = true
    gl.setRenderTarget(fx.target)
    const waves = gl.compileAsync(fx.waves.scene, fx.cam)
    gl.setRenderTarget(null)
    Promise.allSettled([waves, gl.compileAsync(fx.composite.scene, fx.cam), gl.compileAsync(scene, camera)]).then(() => {
      if (!live) return
      compiled.current = true
      invalidate(3)
    })
    return () => { live = false }
  }, [gl, fx, scene, camera, invalidate])

  useFrame((_, delta) => {
    if (!compiled.current) return
    const dt = Math.min(delta, 0.05)
    if (!still) clock.current += dt
    const t = clock.current
    const aspect = size.width / size.height
    const viewH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const pose = phonePose(aspect, viewH)

    const w = fx.waves.u
    w.uTime.value = t
    w.uLine.value = stage.line
    w.uFlow.value = stage.flow
    w.uAspect.value = aspect
    w.uPulse.value = stage.pulse

    const c = fx.composite.u
    c.uTime.value = t
    c.uRes.value.set(size.width, size.height)
    c.uGlow.value.set(0.5 + pose.x / (viewH * aspect), 0.5 + pose.y / viewH)
    c.uLight.value = stage.light
    c.uHero.value = stage.hero
    c.uPhone.value = stage.phone
    c.uPulse.value = stage.pulse
    c.uPortrait.value = aspect < 0.95 ? 1 : 0

    gl.autoClear = false
    gl.setRenderTarget(fx.target)
    gl.render(fx.waves.scene, fx.cam)
    gl.setRenderTarget(null)
    gl.clear()
    gl.render(fx.composite.scene, fx.cam)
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

  return (
    <>
      <Phone field={field} clock={clock} still={still} />
      {intro && <Logo3D field={field} clock={clock} />}
    </>
  )
}

export default function Scene({ still, intro, onReady, onLost }) {
  const [dpr] = useState(() => {
    const coarse = window.matchMedia('(pointer: coarse)').matches
    return Math.min(window.devicePixelRatio || 1, coarse ? 1.6 : 1.75)
  })
  return (
    <Canvas
      aria-hidden="true"
      flat={false}
      dpr={dpr}
      frameloop={still ? 'demand' : 'always'}
      camera={{ fov: 26, position: [0, 0, 10], near: 1, far: 30 }}
      gl={{ antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.setClearColor('#050505')
        gl.toneMapping = THREE.NeutralToneMapping // keeps HIQO red red in the highlights
        gl.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost() })
      }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      <Director still={still} intro={intro} onReady={onReady} />
    </Canvas>
  )
}
