import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ArrowRight, LoaderCircle, X } from 'lucide-react'
import { stage } from '../stage.js'
import useLiquidGlass from './useLiquidGlass.js'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/
const ERRORS = {
  empty: 'Enter your email address.',
  email: 'That address doesn’t look right. Check it and try again.',
  rate: 'Too many attempts. Try again in a few minutes.',
  network: 'We couldn’t reach the server. Check your connection and try again.',
  server: 'Something went wrong on our side. Try again.',
}

async function subscribe(payload) {
  let res
  try {
    res = await fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    })
  } catch {
    return 'network'
  }
  const body = await res.json().catch(() => null)
  if (res.ok && body?.ok) return null
  return ERRORS[body?.error] ? body.error : 'server'
}

export default function NotifyModal({ onClose, still }) {
  const dialog = useRef()
  const panel = useRef()
  const input = useRef()
  const done = useRef()
  const busy = useRef(false)
  const closing = useRef(false)
  const [status, setStatus] = useState('idle') // idle | sending | success
  const [error, setError] = useState(null)

  useLiquidGlass(panel, { radius: 36, rim: 34, strength: 70, blur: 11 })

  useEffect(() => {
    const d = dialog.current
    d.showModal()
    input.current.focus({ preventScroll: true })
    const ctx = gsap.context(() => {
      if (still) return
      gsap.fromTo(d, { '--scrim': 0 }, { '--scrim': 1, duration: 0.25, ease: 'power2.out' })
      gsap.fromTo(panel.current, { y: 26, scale: 0.95, autoAlpha: 0 }, { y: 0, scale: 1, autoAlpha: 1, duration: 0.25, ease: 'power3.out' })
      gsap.from('[data-rise]', { y: 10, autoAlpha: 0, duration: 0.25, stagger: 0.03, delay: 0.05, ease: 'power3.out' })
    }, d)
    // Not opacity on the focused field: hidden elements lose focus.
    return () => { ctx.revert(); if (d.open) d.close() }
  }, [still])

  useEffect(() => {
    if (status !== 'success') return
    done.current.focus({ preventScroll: true })
    if (still) return
    const surge = gsap.timeline()
      .to(stage, { pulse: 1, duration: 0.45, ease: 'power2.out' })
      .to(stage, { pulse: 0, duration: 2.6, ease: 'power2.inOut' })
    const tick = gsap.fromTo('[data-tick] path', { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.7, stagger: 0.25, ease: 'power3.inOut' })
    const rise = gsap.from('[data-done]', { y: 16, autoAlpha: 0, duration: 0.7, stagger: 0.07, delay: 0.2, ease: 'expo.out' })
    return () => { surge.kill(); stage.pulse = 0; tick.revert(); rise.revert() }
  }, [status, still])

  const close = () => {
    if (closing.current) return
    closing.current = true
    if (still) return onClose()
    gsap.to(dialog.current, { '--scrim': 0, duration: 0.18, ease: 'power2.in' })
    gsap.to(panel.current, { y: 26, scale: 0.96, autoAlpha: 0, duration: 0.18, ease: 'power2.in', onComplete: onClose })
  }

  const submit = async (e) => {
    e.preventDefault()
    if (busy.current) return // guards double taps before React re-renders
    const form = new FormData(e.currentTarget)
    const email = String(form.get('email')).trim()
    const fail = (code) => { setError(code); setStatus('idle'); input.current?.focus() }
    if (!email) return fail('empty')
    if (!EMAIL.test(email)) return fail('email')
    busy.current = true
    setError(null)
    setStatus('sending')
    const code = await subscribe({ email, company: form.get('company') })
    busy.current = false
    code ? fail(code) : setStatus('success')
  }

  return (
    <dialog
      ref={dialog}
      className="notify"
      aria-labelledby="notify-title"
      onCancel={(e) => { e.preventDefault(); close() }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) close() }}
    >
      <div ref={panel} className="glass glass-panel w-full max-w-[29rem] p-7 pt-8 sm:p-10">
        <button type="button" className="close" onClick={close} aria-label="Close"><X size={18} strokeWidth={2} /></button>

        {status === 'success' ? (
          <div className="min-h-[13.5rem]">
            <svg data-tick className="mb-7 size-14" viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path pathLength="1" strokeDasharray="1" d="M28 3a25 25 0 1 1 0 50a25 25 0 1 1 0-50" className="text-hiqo" stroke="currentColor" />
              <path pathLength="1" strokeDasharray="1" d="m18.500 28.500 6.800 6.800L38.500 21.500" />
            </svg>
            <h2 id="notify-title" ref={done} tabIndex={-1} data-done className="panel-title outline-none">You’re on the list</h2>
            <p data-done className="mt-4 text-[1.0625rem] leading-relaxed text-silver">We’ll email you when HIQO launches.</p>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="min-h-[13.5rem]">
            <h2 id="notify-title" data-rise className="panel-title pr-12">Be the First to Know</h2>
            <label htmlFor="email" data-rise className="mt-7 mb-2.5 block text-[0.9375rem] text-silver">Email address</label>
            <input
              ref={input} id="email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck="false"
              maxLength={254} placeholder="you@example.com" className="field" readOnly={status === 'sending'}
              aria-invalid={Boolean(error)} aria-describedby="email-error" onInput={() => error && setError(null)}
            />
            <input name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] size-px opacity-0" />
            <p id="email-error" role="alert" className="min-h-[1.5rem] pt-2 text-[0.875rem] leading-snug text-[#ff8f97]">{error && ERRORS[error]}</p>
            <button data-rise type="submit" className="submit group" aria-disabled={status === 'sending'}>
              {status === 'sending'
                ? <><span>Sending</span><LoaderCircle size={20} className="animate-spin" aria-hidden="true" /></>
                : <><span>Notify Me</span><ArrowRight size={20} strokeWidth={2.25} className="transition-transform duration-500 ease-out group-hover:translate-x-1" aria-hidden="true" /></>}
            </button>
          </form>
        )}
      </div>
    </dialog>
  )
}
