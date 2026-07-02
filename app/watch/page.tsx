'use client'
import { Suspense, useMemo, useState, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { useAuction } from '@/hooks/useAuction'
import { Player } from '@/lib/store'
import { MandalaBackground } from '@/components/MandalaBackground'
import { ThemeToggle } from '@/components/ThemeToggle'

const SPIN_STYLE = `
@keyframes playerSpin {
  0%   { transform: perspective(900px) rotateY(0deg); }
  100% { transform: perspective(900px) rotateY(360deg); }
}
@keyframes bidGlow {
  0%,100% { box-shadow: 0 0 0 0 rgba(245,158,11,0); }
  50%     { box-shadow: 0 0 30px 8px rgba(245,158,11,0.4); }
}
@keyframes soldBanner {
  0%   { transform: scale(0.5) rotate(-12deg); opacity: 0; }
  60%  { transform: scale(1.15) rotate(3deg); opacity: 1; }
  100% { transform: scale(1) rotate(-2deg); opacity: 1; }
}
@keyframes tickerScroll {
  from { transform: translateX(100%); }
  to   { transform: translateX(-100%); }
}
`

function placeholderFor(category: string) {
  const map: Record<string,string> = {
    'Batter':        '/players/placeholder-batter.png',
    'Bowler':        '/players/placeholder-bowler.png',
    'All-Rounder':   '/players/placeholder-allrounder.png',
    'Wicket-Keeper': '/players/placeholder-keeper.png',
  }
  return map[category] ?? '/players/placeholder-batter.png'
}

// CSS filter to colorize white-bg silhouette: invert (black→white) then apply hue
function silhouetteFilter(category: string) {
  // invert makes black silhouette white, then sepia+hue+saturate shifts to category color
  const filters: Record<string,string> = {
    'Batter':        'invert(1) sepia(1) saturate(3) hue-rotate(185deg) brightness(1.1)',
    'Bowler':        'invert(1) sepia(1) saturate(3) hue-rotate(90deg) brightness(1.1)',
    'All-Rounder':   'invert(1) sepia(1) saturate(3) hue-rotate(260deg) brightness(1.1)',
    'Wicket-Keeper': 'invert(1) sepia(1) saturate(4) hue-rotate(5deg) brightness(1.1)',
  }
  return filters[category] ?? filters['Batter']
}

function catColor(cat: string) {
  if (cat==='Batter') return '#60A5FA'
  if (cat==='Bowler') return '#4ADE80'
  if (cat==='All-Rounder') return '#C084FC'
  if (cat==='Wicket-Keeper') return '#FCD34D'
  return '#94A3B8'
}

function WatchContent() {
  const params   = useSearchParams()
  const roomCode = (params.get('room') ?? '').toUpperCase()
  const { state, error } = useAuction(roomCode)
  const [spinDir, setSpinDir] = useState(0) // increments each new player for animation restart

  // Detect new player drawn → restart spin animation
  useEffect(() => {
    if (!state) return
    setSpinDir(d => d + 1)
  }, [state?.currentPlayerIndex])

  const cur     = state ? state.players[state.currentPlayerIndex] : null
  const isLive  = cur?.status === 'in-auction'
  const justSold = cur?.status === 'sold'

  const sold    = useMemo(() => state?.players.filter(p => p.status === 'sold') ?? [], [state])
  const unsold  = useMemo(() => state?.players.filter(p => p.status === 'unsold') ?? [], [state])

  const highestBid = useMemo(() => sold.reduce((m, p) => Math.max(m, p.soldPrice ?? 0), 0), [sold])

  function fmt(n: number) { return `${state?.config.currency ?? '₹'}${n}${state?.config.priceUnit ?? 'L'}` }
  function soldTeamOf(p: Player) { return state?.teams.find(t => t.id === p.soldTo) }

  // Split teams into left and right halves
  const leftTeams  = state?.teams.filter((_, i) => i % 2 === 0) ?? []
  const rightTeams = state?.teams.filter((_, i) => i % 2 === 1) ?? []

  // ── Loading / error states
  if (!roomCode) return (
    <div className="min-h-screen flex items-center justify-center">
      <p className="text-red-400">No room code provided</p>
    </div>
  )
  if (error) return (
    <div className="min-h-screen flex items-center justify-center relative">
      <MandalaBackground />
      <div className="relative z-10 card p-10 text-center max-w-sm mx-4">
        <div className="text-6xl mb-4">{error.includes('not found') ? '🔍' : '📡'}</div>
        <h2 className="text-xl font-black mb-2 text-red-400">{error.includes('not found') ? 'Room Not Found' : 'Connection Lost'}</h2>
        <p className="text-gray-400 text-sm mb-5">{error}</p>
        <div className="flex flex-col gap-2">
          <button className="btn-amber w-full py-3" onClick={() => window.location.href = '/'}>← Try Another Code</button>
          {!error.includes('not found') && <button className="btn-ghost w-full py-3" onClick={() => window.location.reload()}>🔄 Refresh</button>}
        </div>
      </div>
    </div>
  )
  if (!state) return (
    <div className="min-h-screen flex items-center justify-center relative">
      <MandalaBackground />
      <div className="relative z-10 text-center">
        <div className="text-5xl mb-4 animate-pulse">👀</div>
        <p className="text-gray-400 text-lg">Connecting to room <strong className="text-amber-400">{roomCode}</strong>…</p>
        <p className="text-gray-600 text-sm mt-2">If this takes more than 8 seconds, the room code may be incorrect.</p>
      </div>
    </div>
  )

  const imgSrc = (cur?.photoUrl?.trim()) ? cur.photoUrl : (cur ? placeholderFor(cur.category) : '')

  return (
    <div className="min-h-screen relative overflow-hidden flex flex-col bg-gray-950">
      <style>{SPIN_STYLE}</style>
      <MandalaBackground />
      <div className="absolute top-4 right-4 z-50"><ThemeToggle /></div>

      {/* ── Header bar ─────────────────────────────────── */}
      <header className="relative z-20 flex items-center justify-between px-6 py-3 border-b border-gray-800/60 bg-gray-950/80 backdrop-blur">
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 uppercase tracking-wider">👀 Spectator</span>
          <span className="font-mono text-amber-400 font-bold">{roomCode}</span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${state.phase==='live'?'bg-green-500/20 text-green-400':state.phase==='paused'?'bg-yellow-500/20 text-yellow-400':'bg-gray-700 text-gray-400'}`}>
            {state.phase.toUpperCase().replace('-',' ')}
          </span>
        </div>
        <div className="flex items-center gap-5 text-sm text-gray-500">
          <span>✅ {sold.length} sold</span>
          <span>⏳ {unsold.length} left</span>
          {highestBid > 0 && <span>💎 Top: <strong className="text-amber-400">{fmt(highestBid)}</strong></span>}
        </div>
      </header>

      {/* ── Main 3-column layout ────────────────────────── */}
      <div className="relative z-10 flex flex-1 gap-4 px-4 py-5 items-start">

        {/* LEFT TEAMS */}
        <div className="w-56 shrink-0 space-y-3 pt-4">
          {leftTeams.map(team => {
            const isBidding  = state.currentBidder === team.id
            const pct        = team.purse > 0 ? (team.spent / team.purse) * 100 : 0
            const remaining  = team.purse - team.spent
            const myPlayers  = state.players.filter(p => p.soldTo === team.id)
            return (
              <div key={team.id}
                style={isBidding ? { animation: 'bidGlow 1.2s ease-in-out infinite', border: '2px solid rgba(245,158,11,0.7)' } : { border: '1px solid rgba(75,85,99,0.4)' }}
                className={`rounded-2xl p-4 transition-all duration-300 ${isBidding ? 'bg-amber-500/10' : 'bg-gray-900/70 backdrop-blur'}`}>
                <div className="flex items-center justify-between mb-2">
                  <p className={`font-black text-sm ${isBidding ? 'text-amber-300' : 'text-white'}`}>{team.name}</p>
                  {isBidding && <span className="text-xs bg-amber-500 text-black font-black px-2 py-0.5 rounded-full animate-pulse">BIDDING</span>}
                </div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-gray-500">Spent: <strong className="text-red-400">{fmt(team.spent)}</strong></span>
                  <span className="text-gray-500">Left: <strong className={remaining < team.purse*0.2 ? 'text-red-400' : 'text-emerald-400'}>{fmt(remaining)}</strong></span>
                </div>
                <div className="w-full bg-gray-800 rounded-full h-1.5 mb-2">
                  <div className={`h-1.5 rounded-full transition-all ${pct>80?'bg-red-500':pct>50?'bg-amber-500':'bg-emerald-500'}`} style={{width:`${pct}%`}}/>
                </div>
                <p className="text-xs text-gray-600">{myPlayers.length} players</p>
              </div>
            )
          })}
        </div>

        {/* CENTER — Current player ─────────────────────── */}
        <div className="flex-1 flex flex-col items-center justify-start pt-2">

          {/* Phase messages */}
          {state.phase === 'setup' && (
            <div className="text-center py-20">
              <div className="text-7xl mb-6 animate-pulse">🏏</div>
              <h2 className="text-3xl font-black text-amber-400 mb-2">Auction Starting Soon</h2>
              <p className="text-gray-500">Waiting for the auctioneer to begin</p>
            </div>
          )}
          {state.phase === 'paused' && (
            <div className="text-center py-20">
              <div className="text-7xl mb-6">⏸</div>
              <h2 className="text-3xl font-black text-yellow-400 mb-2">Auction Paused</h2>
              <p className="text-gray-400">{state.pauseMessage}</p>
            </div>
          )}
          {state.phase === 'done' && (
            <div className="text-center py-20">
              <div className="text-7xl mb-6">🏆</div>
              <h2 className="text-3xl font-black text-amber-400 mb-2">Auction Complete!</h2>
              <p className="text-gray-400">{sold.length} players sold · {state.teams.length} teams</p>
            </div>
          )}

          {(state.phase === 'live' || state.phase === 'second-round') && !cur && (
            <div className="text-center py-20">
              <div className="text-6xl mb-4 animate-pulse">⏳</div>
              <p className="text-gray-400 text-xl">Waiting for next player…</p>
            </div>
          )}

          {cur && (
            <div className="w-full max-w-sm flex flex-col items-center gap-5">
              {/* Marquee badge */}
              {cur.isMarquee && (
                <div className="flex items-center gap-2 bg-amber-500/15 border border-amber-500/40 rounded-full px-5 py-1.5 animate-pulse">
                  <span className="text-amber-400 text-sm font-black tracking-widest">⭐ MARQUEE PLAYER</span>
                </div>
              )}

              {/* Spinning player image */}
              <div className="relative" style={{width:220, height:260}}>
                {/* Glow behind image */}
                <div className="absolute inset-0 rounded-3xl blur-2xl opacity-30"
                  style={{background: `radial-gradient(ellipse at center, ${catColor(cur.category)}, transparent 70%)`}}/>

                {/* Spinning image wrapper — key changes on new player to restart animation */}
                <div key={`spin-${spinDir}`}
                  style={{
                    width: 220, height: 260,
                    borderRadius: 24,
                    overflow: 'hidden',
                    animation: 'playerSpin 12s linear infinite',
                    transformStyle: 'preserve-3d',
                    border: `3px solid ${catColor(cur.category)}40`,
                  }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imgSrc}
                    alt={cur.name}
                    style={{
                      width: '100%', height: '100%', objectFit: 'contain', display: 'block',
                      // Apply color tint only for placeholder images (no custom photo URL)
                      filter: cur.photoUrl?.trim() ? 'none' : silhouetteFilter(cur.category),
                    }}
                    onError={e => {
                      const t = e.target as HTMLImageElement
                      t.src = placeholderFor(cur.category)
                      t.style.filter = silhouetteFilter(cur.category)
                    }}
                  />
                </div>

                {/* SOLD stamp */}
                {justSold && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="bg-red-600/90 text-white font-black text-3xl px-6 py-3 rounded-2xl rotate-[-12deg]"
                      style={{ animation: 'soldBanner 0.5s cubic-bezier(0.34,1.56,0.64,1) forwards' }}>
                      🔨 SOLD!
                    </div>
                  </div>
                )}
              </div>

              {/* Player name & category */}
              <div className="text-center">
                <h2 className="text-3xl font-black text-white leading-tight">{cur.name}</h2>
                <div className="flex items-center justify-center gap-2 mt-1">
                  <span className="text-sm font-bold px-3 py-1 rounded-full" style={{color: catColor(cur.category), background:`${catColor(cur.category)}20`}}>{cur.category}</span>
                  {cur.nationality && <span className="text-sm text-gray-500 font-semibold">{cur.nationality}</span>}
                </div>
              </div>

              {/* Current bid box */}
              {isLive && (
                <div className="w-full bg-gray-900/80 border border-amber-500/30 rounded-2xl p-5 text-center">
                  <p className="text-xs text-gray-500 uppercase tracking-widest mb-1">Current Bid</p>
                  <p className="text-5xl font-black text-amber-400">{fmt(state.currentBid)}</p>
                  {state.currentBidder ? (
                    <p className="text-sm text-gray-400 mt-2">
                      Leading: <strong className="text-white">{state.teams.find(t=>t.id===state.currentBidder)?.name ?? '—'}</strong>
                    </p>
                  ) : (
                    <p className="text-xs text-gray-600 mt-2">Base price · no bids yet</p>
                  )}
                  {/* Timer */}
                  {state.config.timerEnabled && (
                    <div className={`mt-3 text-2xl font-black ${state.timerSeconds<=5?'text-red-400 animate-pulse':state.timerSeconds<=10?'text-amber-400':'text-gray-500'}`}>
                      {state.timerActive ? `⏱ ${state.timerSeconds}s` : '—'}
                    </div>
                  )}
                </div>
              )}

              {/* Sold to banner */}
              {justSold && (
                <div className="w-full bg-green-900/30 border border-green-500/40 rounded-2xl p-4 text-center">
                  <p className="text-green-400 font-black text-xl">🔨 SOLD for {fmt(cur.soldPrice ?? 0)}</p>
                  <p className="text-gray-300 mt-1">to <strong>{soldTeamOf(cur)?.name ?? '—'}</strong></p>
                </div>
              )}

              {/* Extra stats */}
              {Object.keys(cur.extraFields ?? {}).length > 0 && (
                <div className="w-full grid grid-cols-2 gap-2">
                  {Object.entries(cur.extraFields).slice(0,4).map(([k,v]) => (
                    <div key={k} className="bg-gray-800/60 rounded-xl px-3 py-2 text-center">
                      <p className="text-[10px] text-gray-500 uppercase tracking-wide">{k}</p>
                      <p className="text-sm font-bold text-gray-200 mt-0.5">{v}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Base price */}
              <p className="text-xs text-gray-600">Base price: {cur.reservedBase && !state.currentBidder ? '🔒 Hidden' : fmt(cur.basePrice)}</p>
            </div>
          )}
        </div>

        {/* RIGHT TEAMS */}
        <div className="w-56 shrink-0 space-y-3 pt-4">
          {rightTeams.map(team => {
            const isBidding  = state.currentBidder === team.id
            const pct        = team.purse > 0 ? (team.spent / team.purse) * 100 : 0
            const remaining  = team.purse - team.spent
            const myPlayers  = state.players.filter(p => p.soldTo === team.id)
            return (
              <div key={team.id}
                style={isBidding ? { animation: 'bidGlow 1.2s ease-in-out infinite', border: '2px solid rgba(245,158,11,0.7)' } : { border: '1px solid rgba(75,85,99,0.4)' }}
                className={`rounded-2xl p-4 transition-all duration-300 ${isBidding ? 'bg-amber-500/10' : 'bg-gray-900/70 backdrop-blur'}`}>
                <div className="flex items-center justify-between mb-2">
                  <p className={`font-black text-sm ${isBidding ? 'text-amber-300' : 'text-white'}`}>{team.name}</p>
                  {isBidding && <span className="text-xs bg-amber-500 text-black font-black px-2 py-0.5 rounded-full animate-pulse">BIDDING</span>}
                </div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-gray-500">Spent: <strong className="text-red-400">{fmt(team.spent)}</strong></span>
                  <span className="text-gray-500">Left: <strong className={remaining < team.purse*0.2 ? 'text-red-400' : 'text-emerald-400'}>{fmt(remaining)}</strong></span>
                </div>
                <div className="w-full bg-gray-800 rounded-full h-1.5 mb-2">
                  <div className={`h-1.5 rounded-full transition-all ${pct>80?'bg-red-500':pct>50?'bg-amber-500':'bg-emerald-500'}`} style={{width:`${pct}%`}}/>
                </div>
                <p className="text-xs text-gray-600">{myPlayers.length} players</p>
              </div>
            )
          })}
        </div>
      </div>

      {/* ── Bottom scrolling sold ticker ─────────────────── */}
      {sold.length > 0 && (
        <div className="relative z-20 border-t border-gray-800/60 bg-gray-950/90 py-2 overflow-hidden">
          <div className="flex items-center gap-2 whitespace-nowrap"
            style={{ animation: `tickerScroll ${Math.max(20, sold.length * 6)}s linear infinite` }}>
            {/* Repeat enough times so the ticker always fills the viewport seamlessly */}
            {Array.from({ length: Math.max(6, Math.ceil(12 / sold.length)) }).flatMap(() => sold).map((p, i) => {
              const t = soldTeamOf(p)
              return (
                <span key={i} className="inline-flex items-center gap-1.5 text-xs px-4 py-1">
                  <span className="font-bold text-gray-300">{p.name}</span>
                  <span className="text-gray-600">→</span>
                  <span className="text-amber-400 font-bold">{t?.name ?? '—'}</span>
                  <span className="text-gray-600">@</span>
                  <span className="text-emerald-400 font-semibold">{fmt(p.soldPrice ?? 0)}</span>
                  <span className="text-gray-800 mx-2">·</span>
                </span>
              )
            })}
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="relative z-10 text-center py-2 text-gray-800 text-xs">
        Spectator View · AuctionRoom by <span className="text-amber-700">Atul Sharma</span>
      </div>
    </div>
  )
}

export default function WatchPage() {
  return <Suspense><WatchContent /></Suspense>
}
