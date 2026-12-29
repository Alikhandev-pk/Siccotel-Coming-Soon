import { LOGO_H, LOGO_PATH, LOGO_W } from '../logo.js'

/** The approved HIQO mark in brand red, with a pane of gloss that can be swept across it. */
export default function Logo({ ref, className }) {
  return (
    <svg ref={ref} className={className} viewBox={`0 0 ${LOGO_W} ${LOGO_H}`} role="img" aria-label="HIQO">
      <defs>
        <clipPath id="hiqo-mark"><path clipRule="evenodd" d={LOGO_PATH} /></clipPath>
        <linearGradient id="hiqo-gloss">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.42" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="0.68" stopColor="#fff" stopOpacity="0.88" />
          <stop offset="0.74" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path fill="#FF0015" fillRule="evenodd" d={LOGO_PATH} />
      <g clipPath="url(#hiqo-mark)">
        <rect data-gloss x="4200" y="-200" width="1500" height="1500" transform="skewX(-18)" fill="url(#hiqo-gloss)" />
      </g>
    </svg>
  )
}
