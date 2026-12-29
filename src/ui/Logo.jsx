import { LOGO_H, LOGO_PATH, LOGO_W } from '../logo.js'

export default function Logo({ ref, className }) {
  return (
    <svg ref={ref} className={className} viewBox={`0 0 ${LOGO_W} ${LOGO_H}`} role="img" aria-label="HIQO" fill="currentColor">
      <path fillRule="evenodd" d={LOGO_PATH} />
    </svg>
  )
}
