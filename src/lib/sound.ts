import type { FocusSound } from '@/types'

let context: AudioContext | undefined

export function playFocusSound(sound: FocusSound) {
  if (sound === 'silent' || typeof window === 'undefined') return
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume()
    const start = context.currentTime + 0.02
    const patterns: Record<Exclude<FocusSound, 'silent'>, { notes: number[]; duration: number; type: OscillatorType }> = {
      chime: { notes: [523.25, 659.25, 783.99], duration: 0.42, type: 'sine' },
      bell: { notes: [880, 660], duration: 0.65, type: 'sine' },
      beep: { notes: [740, 740], duration: 0.16, type: 'square' },
    }
    const pattern = patterns[sound]
    pattern.notes.forEach((frequency, index) => {
      const oscillator = context!.createOscillator()
      const gain = context!.createGain()
      const at = start + index * pattern.duration * 0.72
      oscillator.type = pattern.type
      oscillator.frequency.setValueAtTime(frequency, at)
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(sound === 'beep' ? 0.09 : 0.16, at + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + pattern.duration)
      oscillator.connect(gain)
      gain.connect(context!.destination)
      oscillator.start(at)
      oscillator.stop(at + pattern.duration + 0.02)
    })
  } catch {
    // Audio can be unavailable until the user interacts with the page.
  }
}
