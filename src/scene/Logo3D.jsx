import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { introLogoWidth, stage } from '../stage.js'
import { LOGO_DEPTH, logoGeometry } from './logoGeometry.js'
import { LIQUID, LOGO } from './shaders.js'
import { bakeStudio } from './studio.js'

const wireVert = /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

/** Hairline logo ahead of the liquid, bent like glass where the metal is about to arrive. */
const wireFrag = /* glsl */ `
precision highp float;
varying vec2 vP;
uniform float uTime, uFill, uAlpha;
uniform vec3 uColor;
${LOGO}
${LIQUID}
void main() {
  float ahead = -liquid(vP, uFill, uTime);
  if (ahead < 0.0) discard;
  float lens = exp(-ahead * ahead / 0.0034);
  vec2 q = vP + vec2(-0.050 * lens, 0.026 * lens * sin(vP.y * 34.0 + uTime * 2.5));
  float sd = logoSd(q);
  float w = max(fwidth(logoSd(vP)), 1e-5);
  float line = smoothstep(w * 1.5, w * 0.4, abs(sd));
  float sliver = smoothstep(w, -w, sd) * smoothstep(0.55, 0.8, lens);
  float a = max(line * 0.95, sliver) * uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
}`

/** The official logo in solid liquid metal. Present only during the intro. */
export default function Logo3D({ field, clock }) {
  const root = useRef()
  const { gl, camera, size } = useThree()

  const parts = useMemo(() => {
    const env = bakeStudio(gl, [
      ['#ffffff', 10, 9, 1.6, [0, 6, 4]],
      ['#ffffff', 14, 0.55, 10, [-4.5, 0, 5]],
      ['#ffffff', 7, 1.8, 7, [5.5, 1, 4.5]],
      ['#ff0015', 6, 3, 9, [-8, -1, 0.5]],
      ['#ff0015', 5, 9, 2.2, [0, -6, 3.5]],
      ['#ff0015', 5, 2.6, 9, [8, 0, -2]],
    ], 0.01)
    const shared = { uTime: { value: 0 }, uFill: { value: 0 }, uLogoField: { value: field.texture }, uLogoExtent: { value: field.extent } }
    const metal = new THREE.MeshStandardMaterial({
      color: '#d9d9de', metalness: 1, roughness: 0.13, envMap: env.texture, envMapIntensity: 1, emissive: '#ffffff', emissiveIntensity: 0,
    })
    metal.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared)
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObj, vObjN, vTx, vTy;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vObjN = normal; vTx = normalMatrix * vec3(1.0, 0.0, 0.0); vTy = normalMatrix * vec3(0.0, 1.0, 0.0);')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vObj, vObjN, vTx, vTy;\nuniform float uTime, uFill;\n${LOGO}\n${LIQUID}`)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat behind = liquid(vObj.xy, uFill, uTime);\nif (behind < 0.0) discard;')
        // Swell the flat face towards its centre line, and ripple it where it is still settling.
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            float face = smoothstep(0.75, 0.98, vObjN.z);
            vec2 e = vec2(0.003, 0.0);
            float sd = logoSd(vObj.xy);
            vec2 grad = vec2(logoSd(vObj.xy + e.xy) - logoSd(vObj.xy - e.xy), logoSd(vObj.xy + e.yx) - logoSd(vObj.xy - e.yx)) / (2.0 * e.x);
            float swell = pow(1.0 - clamp(-sd / 0.040, 0.0, 1.0), 1.6) * 0.85;
            float wet = exp(-behind * 7.0);
            vec2 ripple = vec2(cos(behind * 70.0 - uTime * 7.0), sin(vObj.y * 40.0 + uTime * 4.0) * 0.6) * wet * 0.55;
            vec2 k = (grad * swell + ripple) * face;
            normal = normalize(normal + vTx * k.x + vTy * k.y);
          }`)
    }
    const wire = (color, alpha) => new THREE.ShaderMaterial({
      vertexShader: wireVert, fragmentShader: wireFrag, transparent: true, depthWrite: false,
      uniforms: { ...shared, uColor: { value: new THREE.Color(color) }, uAlpha: { value: alpha } },
    })
    return {
      env, shared, metal,
      wireFront: wire('#f2f2f4', 0), wireBack: wire('#ff0015', 0),
      solid: logoGeometry(),
      plane: new THREE.PlaneGeometry(field.extent.x * 2, field.extent.y * 2),
    }
  }, [gl, field])

  useEffect(() => () => Object.values(parts).forEach((p) => p.dispose?.()), [parts])

  useFrame(() => {
    const g = root.current
    g.visible = stage.logo > 0.001
    if (!g.visible) return
    const viewH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const px = viewH / size.height
    const { dock, dockX, dockY, dockW, near, turn } = stage
    const mix = THREE.MathUtils.lerp
    const width = mix(introLogoWidth(), dockW, dock) * px * (1 + near * 1.5)
    g.scale.setScalar(width)
    g.position.set(
      mix(-near * width * 0.12, (dockX - size.width / 2) * px, dock),
      mix(near * width * 0.02, (size.height / 2 - dockY) * px, dock),
      -(LOGO_DEPTH / 2) * width,
    )
    g.rotation.set(turn * 0.20, turn * -0.62, turn * 0.05)

    parts.shared.uTime.value = clock.current
    parts.shared.uFill.value = stage.fill
    parts.wireFront.uniforms.uAlpha.value = stage.logo
    parts.wireBack.uniforms.uAlpha.value = stage.logo * 0.55
    parts.metal.envMapRotation.set(stage.sweep * 0.25, stage.sweep, 0)
    parts.metal.emissiveIntensity = stage.white * 1.6
  })

  return (
    <group ref={root} visible={false}>
      <mesh geometry={parts.solid} material={parts.metal} />
      <mesh geometry={parts.plane} material={parts.wireBack} position-z={-LOGO_DEPTH / 2} />
      <mesh geometry={parts.plane} material={parts.wireFront} position-z={LOGO_DEPTH / 2 + 0.0005} />
    </group>
  )
}
