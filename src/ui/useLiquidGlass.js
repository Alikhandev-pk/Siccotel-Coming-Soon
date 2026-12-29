import { useEffect } from 'react'

const NS = 'http://www.w3.org/2000/svg'
let uid = 0

// Only Chromium can run an SVG filter as a backdrop. Others keep the CSS blur.
const canRefract = () =>
  Boolean(window.chrome || navigator.userAgentData) && CSS.supports('backdrop-filter', 'url(#a)')

/** Displacement map: neutral in the middle, bending light inwards along the rim. */
function rimMap(w, h, radius, rim) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  const img = ctx.createImageData(w, h)
  const r = Math.min(radius, w / 2, h / 2)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2
      const qx = Math.abs(px) - w / 2 + r, qy = Math.abs(py) - h / 2 + r
      const mx = Math.max(qx, 0), my = Math.max(qy, 0), l = Math.hypot(mx, my)
      const depth = r - l - Math.min(Math.max(qx, qy), 0)
      let nx = 0, ny = 0
      if (l > 0) { nx = mx / l; ny = my / l } else if (qx > qy) nx = 1; else ny = 1
      const bend = Math.max(0, 1 - depth / rim) ** 2
      const i = (y * w + x) * 4
      img.data[i] = 128 - Math.sign(px) * nx * bend * 127
      img.data[i + 1] = 128 - Math.sign(py) * ny * bend * 127
      img.data[i + 2] = 128
      img.data[i + 3] = 255
    }
  ctx.putImageData(img, 0, 0)
  return canvas.toDataURL()
}

/**
 * Gives an element real edge refraction, plus a highlight that follows the pointer
 * (exposed to CSS as --gx / --gy / --ga).
 */
export default function useLiquidGlass(ref, { radius = 999, rim = 22, strength = 46, blur = 3 } = {}) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const cleanups = []

    if (canRefract()) {
      const id = `glass-${++uid}`
      const svg = document.createElementNS(NS, 'svg')
      svg.setAttribute('width', 0)
      svg.setAttribute('height', 0)
      svg.setAttribute('aria-hidden', 'true')
      svg.style.position = 'absolute'
      document.body.append(svg)
      let last = ''
      const update = () => {
        const w = el.offsetWidth, h = el.offsetHeight
        if (!w || !h || last === `${w}x${h}`) return
        last = `${w}x${h}`
        svg.innerHTML = `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
          <feImage href="${rimMap(w, h, radius, rim)}" x="0" y="0" width="${w}" height="${h}" result="map"/>
          <feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="soft"/>
          <feDisplacementMap in="soft" in2="map" scale="${strength}" xChannelSelector="R" yChannelSelector="G"/>
        </filter>`
        el.style.backdropFilter = `url(#${id}) saturate(1.35) brightness(1.15)`
      }
      const ro = new ResizeObserver(update)
      ro.observe(el)
      cleanups.push(() => { ro.disconnect(); svg.remove(); el.style.backdropFilter = '' })
    }

    const move = (e) => {
      const b = el.getBoundingClientRect()
      const x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height
      el.style.setProperty('--gx', `${x * 100}%`)
      el.style.setProperty('--gy', `${y * 100}%`)
      el.style.setProperty('--ga', `${Math.atan2(y - 0.5, x - 0.5) + Math.PI / 2}rad`)
    }
    el.addEventListener('pointermove', move)
    cleanups.push(() => el.removeEventListener('pointermove', move))
    return () => cleanups.forEach((fn) => fn())
  }, [ref, radius, rim, strength, blur])
}
