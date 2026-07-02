'use client'
import { useEffect, useRef } from 'react'

/* ─────────────────────────────────────────────────────────
   Animated Indian-themed background:
   • Two large spinning mandalas (corners)
   • Floating lotus / diya sparks
   • Rangoli-style geometric burst (centre)
   ───────────────────────────────────────────────────────── */

const SAFFRON  = '#FF6B35'
const GOLD     = '#F59E0B'
const DEEPGOLD = '#FCD34D'
const PEACOCK  = '#06B6D4'
const ROSE     = '#F43F5E'
const EMERALD  = '#10B981'
const INDIGO   = '#818CF8'

export function MandalaBackground() {
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none" aria-hidden="true">

      {/* ── Top-left large mandala ── */}
      <div className="absolute -top-20 -left-20 animate-spin-slow" style={{width:520,height:520,opacity:0.18}}>
        <RichMandala size={520} petals={16} rings={5}
          colors={[GOLD, SAFFRON, DEEPGOLD, ROSE, GOLD]}/>
      </div>

      {/* ── Bottom-right large mandala ── */}
      <div className="absolute -bottom-24 -right-24 animate-spin-slow-reverse" style={{width:580,height:580,opacity:0.16}}>
        <RichMandala size={580} petals={20} rings={5}
          colors={[PEACOCK, INDIGO, EMERALD, GOLD, PEACOCK]}/>
      </div>

      {/* ── Centre soft mandala ── */}
      <div className="absolute top-1/2 left-1/2 animate-pulse-slow"
        style={{width:340,height:340,marginLeft:-170,marginTop:-170,opacity:0.10}}>
        <RichMandala size={340} petals={12} rings={4}
          colors={[SAFFRON, GOLD, ROSE, DEEPGOLD]}/>
      </div>

      {/* ── Top-right small accent ── */}
      <div className="absolute -top-10 -right-10 animate-spin-slow" style={{width:260,height:260,opacity:0.14,animationDuration:'45s'}}>
        <RichMandala size={260} petals={8} rings={3}
          colors={[ROSE, GOLD, SAFFRON]}/>
      </div>

      {/* ── Bottom-left small accent ── */}
      <div className="absolute -bottom-10 -left-10 animate-spin-slow-reverse" style={{width:220,height:220,opacity:0.14,animationDuration:'55s'}}>
        <RichMandala size={220} petals={10} rings={3}
          colors={[EMERALD, PEACOCK, INDIGO]}/>
      </div>

      {/* ── Floating sparks / diyas ── */}
      <FloatingSparks />
    </div>
  )
}

/* ─── Rich Mandala SVG ──────────────────────────────────── */
function RichMandala({ size, petals, rings, colors }: {
  size: number; petals: number; rings: number; colors: string[]
}) {
  const cx = size / 2
  const cy = size / 2
  const maxR = size / 2 - 4

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}
      style={{overflow:'visible'}}>
      <defs>
        {colors.map((c, i) => (
          <radialGradient key={i} id={`mg${size}-${i}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={c} stopOpacity="0.9"/>
            <stop offset="100%" stopColor={c} stopOpacity="0.2"/>
          </radialGradient>
        ))}
      </defs>

      {/* Centre dot */}
      <circle cx={cx} cy={cy} r={maxR * 0.06}
        fill={`url(#mg${size}-0)`} />
      <circle cx={cx} cy={cy} r={maxR * 0.10}
        fill="none" stroke={colors[0]} strokeWidth="2" opacity="0.9"/>

      {/* Rings */}
      {Array.from({ length: rings }, (_, ri) => {
        const rFrac = 0.22 + ri * (0.78 / (rings - 1))
        const r = maxR * rFrac
        const col = colors[ri % colors.length]
        const count = petals + ri * 4
        return (
          <g key={ri}>
            {/* Dashed orbit */}
            <circle cx={cx} cy={cy} r={r}
              fill="none" stroke={col} strokeWidth="0.8"
              strokeDasharray={ri % 2 === 0 ? '5 7' : '2 6'}
              opacity="0.55"/>
            {/* Petals / gems */}
            {Array.from({ length: count }, (_, i) => {
              const angle = (i / count) * Math.PI * 2
              const px = cx + Math.cos(angle) * r
              const py = cy + Math.sin(angle) * r
              const deg = (i / count) * 360
              if (ri % 2 === 0) {
                // Diamond petal
                return (
                  <g key={i} transform={`rotate(${deg} ${cx} ${cy})`}>
                    <ellipse cx={cx} cy={cy - r}
                      rx={maxR * 0.045} ry={maxR * 0.11}
                      fill={`url(#mg${size}-${ri % colors.length})`} opacity="0.85"/>
                    <ellipse cx={cx} cy={cy - r}
                      rx={maxR * 0.045} ry={maxR * 0.11}
                      fill="none" stroke={col} strokeWidth="0.6" opacity="0.5"
                      transform={`rotate(8 ${cx} ${cy - r})`}/>
                  </g>
                )
              } else {
                // Star gem
                const s = maxR * 0.04
                const pts = Array.from({ length: 6 }, (_, k) => {
                  const a = (k / 6) * Math.PI * 2
                  const rr = k % 2 === 0 ? s : s * 0.5
                  return `${px + Math.cos(a) * rr},${py + Math.sin(a) * rr}`
                }).join(' ')
                return <polygon key={i} points={pts} fill={col} opacity="0.85"/>
              }
            })}
          </g>
        )
      })}

      {/* Outer spoke ring */}
      {Array.from({ length: petals * 2 }, (_, i) => {
        const angle = (i / (petals * 2)) * Math.PI * 2
        const x1 = cx + Math.cos(angle) * maxR * 0.92
        const y1 = cy + Math.sin(angle) * maxR * 0.92
        const x2 = cx + Math.cos(angle) * maxR * 0.99
        const y2 = cy + Math.sin(angle) * maxR * 0.99
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2}
          stroke={colors[0]} strokeWidth="1.8" opacity="0.7"/>
      })}
      <circle cx={cx} cy={cy} r={maxR * 0.99}
        fill="none" stroke={colors[0]} strokeWidth="1.5" opacity="0.6"/>

      {/* Inner lotus petals */}
      {Array.from({ length: 8 }, (_, i) => {
        const angle = (i / 8) * Math.PI * 2
        return (
          <g key={i} transform={`rotate(${(i/8)*360} ${cx} ${cy})`}>
            <ellipse cx={cx} cy={cy - maxR * 0.16}
              rx={maxR * 0.06} ry={maxR * 0.14}
              fill={colors[1 % colors.length]} opacity="0.7"/>
          </g>
        )
      })}
    </svg>
  )
}

/* ─── Floating sparks (diyas / fireflies) ─────────────── */
function FloatingSparks() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')!

    function resize() {
      canvas!.width  = window.innerWidth
      canvas!.height = window.innerHeight
    }
    resize()
    window.addEventListener('resize', resize)

    const SPARK_COLORS = [GOLD, SAFFRON, DEEPGOLD, ROSE, PEACOCK, EMERALD, INDIGO]
    type Spark = { x: number; y: number; vy: number; vx: number; r: number; color: string; alpha: number; life: number; maxLife: number }

    const sparks: Spark[] = Array.from({ length: 55 }, () => makeSpark(canvas!))

    function makeSpark(c: HTMLCanvasElement): Spark {
      const maxLife = 180 + Math.random() * 240
      return {
        x: Math.random() * c.width,
        y: c.height + 10,
        vy: -(0.4 + Math.random() * 1.0),
        vx: (Math.random() - 0.5) * 0.5,
        r: 1.5 + Math.random() * 3.5,
        color: SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)],
        alpha: 0,
        life: 0,
        maxLife,
      }
    }

    let raf: number
    function draw() {
      ctx.clearRect(0, 0, canvas!.width, canvas!.height)
      sparks.forEach((s, i) => {
        s.life++
        s.x += s.vx
        s.y += s.vy
        // fade in/out
        const t = s.life / s.maxLife
        s.alpha = t < 0.15 ? t / 0.15 : t > 0.75 ? (1 - t) / 0.25 : 1
        s.alpha *= 0.55  // max 55% opacity

        // glow
        const grd = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 2.5)
        grd.addColorStop(0, s.color + 'FF')
        grd.addColorStop(1, s.color + '00')

        ctx.save()
        ctx.globalAlpha = s.alpha
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.r * 2.5, 0, Math.PI * 2)
        ctx.fillStyle = grd
        ctx.fill()
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
        ctx.fillStyle = '#ffffff'
        ctx.fill()
        ctx.restore()

        if (s.life >= s.maxLife) sparks[i] = makeSpark(canvas!)
      })
      raf = requestAnimationFrame(draw)
    }
    draw()

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return (
    <canvas ref={canvasRef}
      className="absolute inset-0 w-full h-full"
      style={{ mixBlendMode: 'screen' }}/>
  )
}
