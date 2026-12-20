import { useEffect, useRef, useState } from 'react'
import { cn } from 'cn'

const HEART_PATH =
  'M8 13.2S2.4 9.9 2.4 5.8a2.9 2.9 0 0 1 5.6-1 2.9 2.9 0 0 1 5.6 1c0 4.1-5.6 7.4-5.6 7.4Z'
const CHECK_PATH_1 = 'M1.6 8.7 4.5 11.6 9.6 5.4'
const CHECK_PATH_2 = 'M7.6 11 8.8 12.2 14.4 5.8'

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={CHECK_PATH_1} />
      <path d={CHECK_PATH_2} opacity="0.55" />
    </svg>
  )
}

// The sample room uses the same markup and classes as the real chat
// (MessageItem). One design system, two places. No bespoke landing styles.
export function SpreadVignette() {
  const spreadRef = useRef<HTMLElement | null>(null)
  const gridRef = useRef<HTMLDivElement | null>(null)
  const timerRef = useRef<number | null>(null)
  const pausedRef = useRef(false)
  const inViewRef = useRef(false)
  const userTookOverRef = useRef(false)

  const [phase, setPhase] = useState<'typing' | 'done'>('done')
  const [receiptSeen, setReceiptSeen] = useState(true)
  const [heartVisible, setHeartVisible] = useState(true)
  const [heartPressed, setHeartPressed] = useState(true)
  const [heartCount, setHeartCount] = useState(2)
  const [heartPop, setHeartPop] = useState(false)

  useEffect(() => {
    if (prefersReducedMotion()) return

    const spread = spreadRef.current
    const grid = gridRef.current
    if (!spread || !grid) return

    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }

    const later = (fn: () => void, ms: number) => {
      clearTimer()
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        if (pausedRef.current || !inViewRef.current || document.hidden) {
          pausedRef.current = false
          later(fn, 450)
          return
        }
        fn()
      }, ms)
    }

    const runCycle = () => {
      if (userTookOverRef.current) return
      // Beat 1: typing
      setPhase('typing')
      setReceiptSeen(false)
      setHeartVisible(false)
      later(() => {
        // Beat 2: the message lands
        setPhase('done')
        later(() => {
          // Beat 3: the stamp and the receipt catch up
          setHeartVisible(true)
          setHeartPressed(true)
          setHeartCount(2)
          setHeartPop(true)
          setReceiptSeen(true)
          setPhase('done')
          later(() => {
            setHeartPop(false)
            if (
              !pausedRef.current &&
              inViewRef.current &&
              !userTookOverRef.current
            ) {
              runCycle()
            }
          }, 7000)
        }, 1100)
      }, 1900)
    }

    const onPointerEnter = () => {
      pausedRef.current = true
    }
    const onPointerLeave = () => {
      pausedRef.current = false
    }
    const onFocusIn = () => {
      pausedRef.current = true
    }
    const onFocusOut = () => {
      pausedRef.current = false
    }
    spread.addEventListener('pointerenter', onPointerEnter)
    spread.addEventListener('pointerleave', onPointerLeave)
    spread.addEventListener('focusin', onFocusIn)
    spread.addEventListener('focusout', onFocusOut)

    let observer: IntersectionObserver | null = null
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              inViewRef.current = true
              if (timerRef.current === null) {
                later(runCycle, 900)
              }
            } else {
              inViewRef.current = false
            }
          })
        },
        { threshold: 0.25 },
      )
      observer.observe(grid)
    } else {
      inViewRef.current = true
      later(runCycle, 900)
    }

    return () => {
      clearTimer()
      observer?.disconnect()
      spread.removeEventListener('pointerenter', onPointerEnter)
      spread.removeEventListener('pointerleave', onPointerLeave)
      spread.removeEventListener('focusin', onFocusIn)
      spread.removeEventListener('focusout', onFocusOut)
    }
  }, [])

  const handleHeart = () => {
    userTookOverRef.current = true
    const next = !heartPressed
    setHeartPressed(next)
    setHeartCount(next ? 2 : 1)
    setHeartPop(false)
  }

  return (
    <section className="spread-wrap">
      <div className="container">
        <figure
          ref={spreadRef}
          className="spread"
          id="spread"
          data-phase={phase}
          aria-label="Example 2gist conversation"
        >
          <div className="spread-head">
            <span className="spread-title">An example room.</span>
            <span className="spread-live">
              <span className="live-dot" aria-hidden="true" />
              <span className="live-meta">
                <span className="live-word">live · </span>09:43
              </span>
            </span>
          </div>

          <div className="spread-messages" ref={gridRef}>
            <article className="m-in">
              <div className="m-in-body">
                <div className="m-head">
                  <span className="m-name">Juhayfa</span>
                  <span className="m-time">09:41</span>
                </div>
                <p className="m-text">Hey, did the new realtime layer ship?</p>
              </div>
            </article>

            <article className="m-out">
              <div className="m-out-bubble">
                <div className="ink-card">
                  Just did. Messages, typing and presence are all live.
                </div>
              </div>
              <div className="m-meta">
                <span>09:42</span>
                <span aria-hidden="true">·</span>
                <span className={cn('seen', !receiptSeen && 'is-delivered')}>
                  <CheckIcon />
                  <span>{receiptSeen ? 'Seen' : 'Delivered'}</span>
                </span>
              </div>
            </article>

            <article className="m-in">
              <div className="m-in-body">
                <div className="m-head">
                  <span className="m-name">Juhayfa</span>
                  <span className="m-time">09:42</span>
                </div>
                <p className="reply-quote">
                  <span className="q-name">Khaalid</span>
                  <span className="q-text">
                    Just did. Messages, typing and presence are all live.
                  </span>
                </p>
                <p className="m-text">Nice. Reactions working too?</p>
              </div>
            </article>

            <article className="m-out">
              <div className="m-out-bubble">
                <div className="ink-card">Try it on that message.</div>
              </div>
              <div className="m-meta">
                <span>09:43</span>
                <span aria-hidden="true">·</span>
                <span className="seen is-delivered">
                  <CheckIcon />
                  <span>Delivered</span>
                </span>
              </div>
              <div className="stamp-row">
                <button
                  type="button"
                  className={cn('stamp', heartPop && 'pop')}
                  style={{ visibility: heartVisible ? undefined : 'hidden' }}
                  aria-pressed={heartPressed}
                  aria-label="Heart reaction"
                  onClick={handleHeart}
                >
                  <svg
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d={HEART_PATH} />
                  </svg>
                  <span>{heartCount}</span>
                </button>
              </div>
            </article>

            <div className="live-slot">
              <article className="m-in live-final">
                <div className="m-in-body">
                  <div className="m-head">
                    <span className="m-name">Juhayfa</span>
                    <span className="m-time">09:43</span>
                  </div>
                  <p className="m-text">
                    Yep, read receipts are in as well.{' '}
                    <span className="edited">(edited)</span>
                  </p>
                </div>
              </article>
              <div className="typing-row typing-line" aria-hidden="true">
                <span className="avatar avatar-clay">J</span>
                <span className="typing-copy">
                  <span className="typing-dots">
                    <span />
                    <span />
                    <span />
                  </span>
                  Juhayfa is typing
                </span>
              </div>
            </div>
          </div>
        </figure>
      </div>
    </section>
  )
}
