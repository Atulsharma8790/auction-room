'use client'
import { useEffect, useRef } from 'react'

interface Props { trigger: boolean; enabled: boolean }

export function SoldSound({ trigger, enabled }: Props) {
  const ctx    = useRef<AudioContext | null>(null)
  const fired  = useRef(false)

  useEffect(() => {
    if (!trigger || !enabled) { fired.current = false; return }
    if (fired.current) return
    fired.current = true
    if (!ctx.current) ctx.current = new AudioContext()
    const ac = ctx.current
    // Gavel slam: low thud + high crack
    const notes = [
      { freq: 200, start: 0,    dur: 0.12, vol: 0.5, type: 'sawtooth' as OscillatorType },
      { freq: 800, start: 0.05, dur: 0.08, vol: 0.3, type: 'square'   as OscillatorType },
      { freq: 600, start: 0.15, dur: 0.15, vol: 0.25, type: 'sine'    as OscillatorType },
      // crowd cheer approximation: white noise burst
    ]
    notes.forEach(n => {
      const osc  = ac.createOscillator()
      const gain = ac.createGain()
      osc.connect(gain); gain.connect(ac.destination)
      osc.type = n.type; osc.frequency.value = n.freq
      gain.gain.setValueAtTime(n.vol, ac.currentTime + n.start)
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + n.start + n.dur)
      osc.start(ac.currentTime + n.start)
      osc.stop(ac.currentTime + n.start + n.dur + 0.01)
    })
    // noise burst for crowd cheer
    const bufSamples = Math.floor(ac.sampleRate * 0.3)
    const buf  = ac.createBuffer(1, bufSamples, ac.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < bufSamples; i++) data[i] = (Math.random() * 2 - 1) * 0.08
    const src  = ac.createBufferSource()
    const gain = ac.createGain()
    src.buffer = buf; src.connect(gain); gain.connect(ac.destination)
    gain.gain.setValueAtTime(0.3, ac.currentTime + 0.1)
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.4)
    src.start(ac.currentTime + 0.1)
  }, [trigger, enabled])

  return null
}
