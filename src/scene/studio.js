import * as THREE from 'three'

/** Bakes a dark studio (list of light cards) into an environment map for metal. */
export function bakeStudio(gl, cards, blur = 0.015) {
  const scene = new THREE.Scene()
  for (const [color, power, w, h, pos] of cards) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }),
    )
    m.position.set(...pos)
    m.lookAt(0, 0, 0)
    scene.add(m)
  }
  const pmrem = new THREE.PMREMGenerator(gl)
  const target = pmrem.fromScene(scene, blur)
  pmrem.dispose()
  scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() })
  return target
}
