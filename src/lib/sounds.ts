export type SoundKind = 'sent' | 'received' | 'reaction'

const SETTING_KEY = '2gist-sounds'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noiseBuffer: AudioBuffer | null = null

export function isSoundEnabled() {
  try {
    return localStorage.getItem(SETTING_KEY) !== 'off'
  } catch {
    return true
  }
}

export function setSoundEnabled(enabled: boolean) {
  try {
    localStorage.setItem(SETTING_KEY, enabled ? 'on' : 'off')
  } catch {
    // Storage unavailable: the in-memory default still applies.
  }
}

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  try {
    if (!ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (!AudioCtor) return null
      ctx = new AudioCtor()
      master = ctx.createGain()
      master.gain.value = 0.9
      master.connect(ctx.destination)
    }
    return ctx
  } catch {
    return null
  }
}

function unlock() {
  const ac = ensureContext()
  if (ac && ac.state === 'suspended') {
    void ac.resume().catch(() => undefined)
  }
}

/**
 * Browsers only allow audio after the user has interacted with the page.
 * Listen for the first gestures and resume the context then; sounds
 * attempted before that are dropped silently (see playSound).
 */
export function initSounds() {
  if (typeof window === 'undefined') return
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) unlock()
  })
}

function tone(options: {
  freqFrom: number
  freqTo: number
  duration: number
  delay?: number
  peak?: number
  type?: OscillatorType
}) {
  const ac = ctx
  if (!ac || !master) return
  const { freqFrom, freqTo, duration, delay = 0, peak = 0.1, type = 'sine' } = options
  const start = ac.currentTime + delay
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freqFrom, start)
  osc.frequency.exponentialRampToValueAtTime(Math.max(freqTo, 1), start + duration)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
  osc.connect(gain)
  gain.connect(master)
  osc.start(start)
  osc.stop(start + duration + 0.05)
}

function whoosh() {
  const ac = ctx
  if (!ac || !master) return
  if (!noiseBuffer) {
    const length = Math.floor(ac.sampleRate * 0.25)
    noiseBuffer = ac.createBuffer(1, length, ac.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1
  }
  const source = ac.createBufferSource()
  source.buffer = noiseBuffer
  const filter = ac.createBiquadFilter()
  filter.type = 'bandpass'
  filter.Q.value = 1.1
  const start = ac.currentTime
  filter.frequency.setValueAtTime(850, start)
  filter.frequency.exponentialRampToValueAtTime(2600, start + 0.16)
  const gain = ac.createGain()
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(0.14, start + 0.03)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.19)
  source.connect(filter)
  filter.connect(gain)
  gain.connect(master)
  source.start(start)
  source.stop(start + 0.22)
}

export function playSound(kind: SoundKind) {
  if (!isSoundEnabled()) return
  try {
    const ac = ensureContext()
    if (!ac) return
    if (ac.state !== 'running') {
      // Not unlocked yet (no user gesture so far): drop this sound rather
      // than scheduling it to fire late after a future unlock.
      void ac.resume().catch(() => undefined)
      return
    }
    if (kind === 'sent') {
      whoosh()
    } else if (kind === 'received') {
      tone({ freqFrom: 987.77, freqTo: 987.77, duration: 0.32, peak: 0.09 })
      tone({
        freqFrom: 1318.51,
        freqTo: 1318.51,
        duration: 0.38,
        delay: 0.07,
        peak: 0.07,
      })
    } else {
      tone({ freqFrom: 640, freqTo: 390, duration: 0.09, peak: 0.1, type: 'triangle' })
    }
  } catch {
    // Sounds are best effort; never let audio break the chat.
  }
}
