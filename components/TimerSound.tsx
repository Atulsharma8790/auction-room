'use client'
import { useEffect, useRef } from 'react'

interface Props { seconds: number; active: boolean; enabled: boolean }

export function TimerSound({ seconds, active, enabled }: Props) {
  const ctx = useRef<AudioContext | null>(null)

  function beep(freq: number, dur: number, vol: number) {
    if (!enabled) return
    if (!ctx.current) ctx.current = new AudioContext()
    const osc  = ctx.current.createOscillator()
    const gain = ctx.current.createGain()
    osc.connect(gain); gain.connect(ctx.current.destination)
    osc.frequency.value = freq
    osc.type = 'sine'
    gain.gain.setValueAtTime(vol, ctx.current.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.current.currentTime + dur)
    osc.start(); osc.stop(ctx.current.currentTime + dur)
  }

  useEffect(() => {
    if (!active || !enabled) return
    if (seconds === 10) beep(880, 0.08, 0.15)
    else if (seconds <= 5 && seconds > 0) beep(seconds === 1 ? 1320 : 1100, seconds === 1 ? 0.2 : 0.1, seconds === 1 ? 0.4 : 0.25)
  }, [seconds, active, enabled])

  return null
}
