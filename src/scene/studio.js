import * as THREE from 'three'

// Light cards around the phone: colour, power, width, height, position. Long strips, as in
// car photography, so the metal reads as clean unbroken lines.
const CARDS = [
  ['#f4f5fa', 9, 0.55, 9, [-6, 1.5, 1.6]], // tall strip, left
  ['#f4f5fa', 5, 7, 0.7, [0.5, 6, 1.2]], // overhead bar
  ['#f4f5fa', 7, 0.42, 8, [4.3, 1, -4.4]], // hairline down the visible side
  ['#8d8f98', 0.55, 4, 5, [-3, 3, 6]], // weak front fill
  ['#ff0008', 1.1, 0.9, 7, [6.2, -0.5, -0.6]], // the eclipse, behind right
  ['#ff0008', 1.4, 1.2, 6, [-5, -2, -3.5]], // and behind left
]

/** Bakes the studio into an environment map for the physical materials. */
export function bakeStudio(gl) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0.012, 0.012, 0.013)
  for (const [color, power, w, h, pos] of CARDS) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide, toneMapped: false }),
    )
    m.position.set(...pos)
    m.lookAt(0, 0, 0)
    scene.add(m)
  }
  const pmrem = new THREE.PMREMGenerator(gl)
  const target = pmrem.fromScene(scene, 0.012)
  pmrem.dispose()
  scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() })
  return target
}
