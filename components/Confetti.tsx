'use client'
import { useEffect, useRef } from 'react'

const COLORS = ['#F59E0B','#EF4444','#10B981','#3B82F6','#8B5CF6','#F97316','#EC4899','#ffffff']

export function Confetti({ trigger }: { trigger: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const ctx = c.getContext('2d')!

    // Always clear when trigger turns off
    if (!trigger) {
      ctx.clearRect(0, 0, c.width, c.height)
      return
    }

    c.width  = window.innerWidth
    c.height = window.innerHeight

    type Particle = { x:number; y:number; vx:number; vy:number; color:string; size:number; angle:number; spin:number; shape:'rect'|'circle' }
    const particles: Particle[] = Array.from({length: 200}, () => ({
      x: Math.random() * c.width,
      y: -20 - Math.random() * 300,
      vx: (Math.random() - 0.5) * 5,
      vy: 3 + Math.random() * 5,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      size: 6 + Math.random() * 10,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.2,
      shape: Math.random() > 0.5 ? 'rect' : 'circle',
    }))

    const TOTAL_FRAMES = 160
    const w = c.width, h = c.height
    let frame = 0
    let raf: number
    function draw() {
      ctx.clearRect(0, 0, w, h)
      const alpha = Math.max(0, 1 - frame / TOTAL_FRAMES)
      particles.forEach(p => {
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.angle)
        ctx.fillStyle = p.color
        ctx.globalAlpha = alpha
        if (p.shape === 'rect') ctx.fillRect(-p.size/2, -p.size/4, p.size, p.size/2)
        else { ctx.beginPath(); ctx.arc(0, 0, p.size/2, 0, Math.PI*2); ctx.fill() }
        ctx.restore()
        p.x += p.vx; p.y += p.vy; p.angle += p.spin; p.vy += 0.06
      })
      frame++
      if (frame < TOTAL_FRAMES) {
        raf = requestAnimationFrame(draw)
      } else {
        ctx.clearRect(0, 0, w, h)
      }
    }
    draw()

    return () => {
      cancelAnimationFrame(raf)
      // Always wipe canvas on cleanup so no stale particles remain
      if (canvas.current) {
        const cc = canvas.current
        cc.getContext('2d')?.clearRect(0, 0, cc.width, cc.height)
      }
    }
  }, [trigger])

  return (
    <canvas ref={canvas} className="fixed inset-0 pointer-events-none z-[100]"
      style={{width:'100vw', height:'100vh'}}/>
  )
}
