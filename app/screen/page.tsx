'use client'
import { Suspense, useState, useRef, useEffect } from 'react'
import { ThemeToggle } from '@/components/ThemeToggle'
import { MandalaBackground } from '@/components/MandalaBackground'
import { Confetti } from '@/components/Confetti'
import { SoldSound } from '@/components/SoldSound'
import { useSearchParams } from 'next/navigation'
import { useAuction } from '@/hooks/useAuction'

function catColor(role: string) {
  if (role==='Batter') return '#60A5FA'
  if (role==='Bowler') return '#4ADE80'
  if (role==='All-Rounder') return '#C084FC'
  if (role==='Wicket-Keeper') return '#FCD34D'
  return '#94A3B8'
}

function placeholderFor(category: string) {
  const map: Record<string,string> = {
    'Batter':        '/players/placeholder-batter.png',
    'Bowler':        '/players/placeholder-bowler.png',
    'All-Rounder':   '/players/placeholder-allrounder.png',
    'Wicket-Keeper': '/players/placeholder-keeper.png',
  }
  return map[category] ?? '/players/placeholder-batter.png'
}

function silhouetteFilter(category: string) {
  const filters: Record<string,string> = {
    'Batter':        'invert(1) sepia(1) saturate(3) hue-rotate(185deg) brightness(1.1)',
    'Bowler':        'invert(1) sepia(1) saturate(3) hue-rotate(90deg) brightness(1.1)',
    'All-Rounder':   'invert(1) sepia(1) saturate(3) hue-rotate(260deg) brightness(1.1)',
    'Wicket-Keeper': 'invert(1) sepia(1) saturate(4) hue-rotate(5deg) brightness(1.1)',
  }
  return filters[category] ?? filters['Batter']
}

function ScreenInner() {
  const params = useSearchParams()
  const roomCode = (params.get('room')??'').toUpperCase()
  const { state, error } = useAuction(roomCode)
  const [soldTrigger, setSoldTrigger] = useState(false)
  const [confetti, setConfetti]       = useState(false)
  const [spotlight, setSpotlight]     = useState(false)  // marquee entrance
  const prevPlayerIdx = useRef(-1)
  const prevStatus    = useRef('')

  useEffect(() => {
    if (!state) return
    const cur = state.players[state.currentPlayerIndex]
    // Player just entered auction (new draw)
    if (state.currentPlayerIndex !== prevPlayerIdx.current && cur?.status === 'in-auction') {
      prevPlayerIdx.current = state.currentPlayerIndex
      if (cur.isMarquee) { setSpotlight(true); setTimeout(() => setSpotlight(false), 3000) }
    }
    // Player just sold
    const statusKey = cur ? `${cur.id}-${cur.status}` : ''
    if (cur?.status === 'sold' && prevStatus.current !== statusKey) {
      prevStatus.current = statusKey
      setSoldTrigger(t => !t)
      setConfetti(true); setTimeout(() => setConfetti(false), 3500)
    }
  }, [state])

  if (!state) return (
    <div className="min-h-screen flex items-center justify-center bg-gray-950">
      {error
        ? <div className="text-center"><p className="text-red-400 text-2xl mb-2">Room not found</p><p className="text-gray-600">{error}</p></div>
        : <p className="text-gray-400 text-2xl">Connecting to {roomCode}...</p>}
    </div>
  )

  const { currency: cur, priceUnit: unit } = state.config
  const fmt = (n: number) => `${cur}${n}${unit}`

  const curPlayer   = state.currentPlayerIndex >= 0 ? state.players[state.currentPlayerIndex] : undefined
  const curBidTeam  = state.currentBidder ? state.teams.find(t => t.id === state.currentBidder) : undefined
  const soldCount   = state.players.filter(p=>p.status==='sold').length
  const timerPct    = state.config.timerEnabled ? (state.timerSeconds/state.config.timerDuration)*100 : 100
  const timerColor  = state.timerSeconds <= 5 ? '#EF4444' : state.timerSeconds <= 10 ? '#F59E0B' : '#22C55E'
  const justSold    = curPlayer?.status === 'sold'
  const soldToTeam  = justSold && curPlayer?.soldTo ? state.teams.find(t=>t.id===curPlayer.soldTo) : null

  return (
    <div className="relative min-h-screen bg-gray-950 flex flex-col" style={{fontFamily:'Inter,system-ui,sans-serif'}}>
      <MandalaBackground />
      <Confetti trigger={confetti} />
      <SoldSound trigger={soldTrigger} enabled={true} />

      {/* Marquee spotlight overlay */}
      {spotlight && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 animate-in fade-in duration-500">
          <div className="text-center animate-bounce">
            <p className="text-amber-400 text-2xl font-black tracking-widest mb-4 uppercase">⭐ Marquee Player ⭐</p>
            <div className="text-8xl mb-4">🏏</div>
            <p className="text-white text-5xl font-black">{state?.players[state.currentPlayerIndex]?.name}</p>
          </div>
        </div>
      )}
      {/* Top bar */}
      <div className="flex items-center justify-between px-10 py-4 border-b border-gray-800">
        <div className="flex items-center gap-4">
          <div>
            <p className="text-xs text-gray-500 font-semibold uppercase tracking-widest">Big Screen</p>
            <span className="text-2xl font-black">🔨 Auction Room</span>
          </div>
          <span className="text-sm font-mono bg-amber-500/10 border border-amber-500/30 text-amber-400 px-3 py-1 rounded-full">{roomCode}</span>
          {state.currentCategory && (
            <span className="text-sm font-bold bg-blue-500/10 border border-blue-500/30 text-blue-400 px-3 py-1 rounded-full">
              {state.currentCategory}
            </span>
          )}
          {state.phase === 'paused' && (
            <span className="text-sm font-bold bg-yellow-500/20 text-yellow-400 px-3 py-1 rounded-full animate-pulse">⏸ PAUSED</span>
          )}
          {state.phase === 'second-round' && (
            <span className="text-sm font-bold bg-blue-500/20 text-blue-400 px-3 py-1 rounded-full">🔄 SECOND ROUND</span>
          )}
        </div>
        <div className="flex gap-6 text-gray-400 text-sm items-center">
          <span>✅ {soldCount} Sold</span>
          <span>⏳ {state.players.filter(p=>p.status==='unsold').length} Remaining</span>
          <span>🏆 {state.teams.length} Teams</span>
          <ThemeToggle />
        </div>
      </div>

      {/* Pause screen */}
      {state.phase === 'paused' && (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <p className="text-8xl mb-6">⏸</p>
            <h2 className="text-5xl font-black mb-4">Auction Paused</h2>
            <p className="text-gray-400 text-2xl">{state.pauseMessage}</p>
          </div>
        </div>
      )}

      {state.phase !== 'paused' && (
        <div className="flex flex-1 gap-6 px-10 py-8">
          {/* Main player area */}
          <div className="flex-1 flex flex-col items-center justify-center">
            {(state.phase==='setup') && (
              <div className="text-center">
                <p className="text-8xl mb-8">🔨</p>
                <h1 className="text-6xl font-black mb-4">Auction Starting Soon</h1>
                <p className="text-gray-500 text-2xl">Room: <span className="text-amber-400 font-mono font-black tracking-widest">{roomCode}</span></p>
              </div>
            )}
            {state.phase==='done' && (
              <div className="text-center">
                <p className="text-8xl mb-8">🏆</p>
                <h1 className="text-6xl font-black mb-4">Auction Complete!</h1>
                <p className="text-gray-400 text-2xl">{soldCount} players sold across {state.teams.length} teams</p>
              </div>
            )}
            {(state.phase==='live'||state.phase==='second-round') && !curPlayer && (
              <div className="text-center"><p className="text-gray-400 text-3xl">⏳ Waiting for next player...</p></div>
            )}
            {(state.phase==='live'||state.phase==='second-round') && curPlayer && (
              <div className="w-full max-w-2xl">
                {/* SOLD banner */}
                {justSold && (
                  <div className="text-center mb-6">
                    <div className="inline-block bg-green-500 text-gray-950 font-black text-5xl px-12 py-4 rounded-3xl shadow-2xl shadow-green-500/30">
                      SOLD! 🔨 → {soldToTeam?.name ?? ''}
                    </div>
                  </div>
                )}

                <div className="bg-gray-900 border border-gray-800 rounded-3xl p-8">
                  <div className="flex items-start gap-8">
                    <div className="w-48 h-48 rounded-2xl bg-gray-900 flex items-center justify-center overflow-hidden shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={curPlayer.photoUrl?.trim() || placeholderFor(curPlayer.category)}
                        alt={curPlayer.name}
                        className="w-full h-full object-contain"
                        style={{ filter: curPlayer.photoUrl?.trim() ? 'none' : silhouetteFilter(curPlayer.category) }}
                        onError={e => {
                          const t = e.target as HTMLImageElement
                          t.src = placeholderFor(curPlayer.category)
                          t.style.filter = silhouetteFilter(curPlayer.category)
                        }}
                      />
                    </div>
                    <div className="flex-1">
                      <h2 className="text-5xl font-black text-white mb-3">{curPlayer.name}</h2>
                      <div className="flex gap-3 mb-4 flex-wrap">
                        <span className="text-xl font-bold px-3 py-1 rounded-full" style={{color:catColor(curPlayer.category),background:`${catColor(curPlayer.category)}20`}}>
                          {curPlayer.category}
                        </span>
                        {curPlayer.nationality && <span className="text-xl font-bold px-3 py-1 rounded-full bg-gray-700 text-gray-300">{curPlayer.nationality}</span>}
                      </div>
                      <div className="flex gap-8 flex-wrap">
                        {Object.entries(curPlayer.extraFields).slice(0,4).map(([k,v]) => (
                          <div key={k}><p className="text-gray-500 text-sm">{k}</p><p className="text-white text-3xl font-black">{v}</p></div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-8 grid grid-cols-3 gap-6 items-center">
                    <div className="text-center">
                      <p className="text-gray-500 text-sm mb-1">BASE PRICE</p>
                      <p className="text-3xl font-black text-gray-400">{fmt(curPlayer.basePrice)}</p>
                    </div>
                    <div className="text-center">
                      <p className="text-gray-500 text-sm mb-1">CURRENT BID</p>
                      <p className="text-6xl font-black text-amber-400">{fmt(state.currentBid)}</p>
                      {curBidTeam
                        ? <p className="text-gray-300 mt-1 font-bold">{curBidTeam.name}</p>
                        : <p className="text-gray-600 mt-1">No bids yet</p>}
                    </div>
                    <div className="flex flex-col items-center">
                      {state.config.timerEnabled ? (
                        <>
                          <p className="text-gray-500 text-sm mb-2">TIMER</p>
                          <div className="relative w-20 h-20">
                            <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                              <circle cx="40" cy="40" r="34" fill="none" stroke="#1F2937" strokeWidth="8"/>
                              <circle cx="40" cy="40" r="34" fill="none" stroke={timerColor} strokeWidth="8"
                                strokeDasharray={`${2*Math.PI*34}`} strokeDashoffset={`${2*Math.PI*34*(1-timerPct/100)}`}
                                style={{transition:'stroke-dashoffset 0.9s linear,stroke 0.3s'}}/>
                            </svg>
                            <div className="absolute inset-0 flex items-center justify-center">
                              <span className="text-2xl font-black" style={{color:timerColor}}>{state.timerSeconds}</span>
                            </div>
                          </div>
                        </>
                      ) : (
                        <p className="text-gray-600 text-sm">No timer</p>
                      )}
                    </div>
                  </div>

                  {state.config.timerEnabled && (
                    <div className="mt-6">
                      <div className="h-2 bg-gray-800 rounded-full overflow-hidden">
                        <div className="h-full rounded-full transition-all" style={{width:`${timerPct}%`,background:timerColor}}/>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Leaderboard */}
          <div className="w-72 shrink-0 flex flex-col gap-3">
            <p className="text-gray-500 text-xs font-bold tracking-widest uppercase">Leaderboard</p>
            {[...state.teams].sort((a,b)=>(b.purse-b.spent)-(a.purse-a.spent)).map(team => {
              const spent = team.spent
              const pct = Math.round((spent/team.purse)*100)
              const isWinning = state.currentBidder === team.id
              return (
                <div key={team.id} className={`bg-gray-900 border rounded-2xl p-4 transition-all ${isWinning?'border-amber-500 shadow-lg shadow-amber-500/10':'border-gray-800'}`}>
                  <div className="flex justify-between items-start mb-1">
                    <div>
                      <p className="font-bold text-sm">{team.name}</p>
                      <p className="text-xs text-gray-600">{team.ownerName}</p>
                    </div>
                    {isWinning && <span className="text-xs font-bold text-amber-400 animate-pulse">BIDDING</span>}
                  </div>
                  <p className="text-amber-400 font-black text-lg">{fmt(team.purse-spent)} <span className="text-gray-600 text-xs font-normal">left</span></p>
                  <div className="h-1 bg-gray-800 rounded-full overflow-hidden mt-2 mb-1">
                    <div className="h-full bg-amber-500/60 rounded-full" style={{width:`${pct}%`}}/>
                  </div>
                  <div className="flex justify-between text-xs text-gray-600">
                    <span>{team.players.length}/{team.maxPlayers} players (min {team.minPlayers})</span>
                    <span>{fmt(spent)} spent</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
      {/* Auctioneer message ticker */}
      {(state?.messages ?? []).length > 0 && (() => {
        const last = state.messages[state.messages.length - 1]
        const isRecent = Date.now() - last.ts < 30000
        return isRecent ? (
          <div className="fixed bottom-0 left-0 right-0 bg-amber-500/95 text-gray-950 py-3 px-10 flex items-center gap-4">
            <span className="text-2xl">📢</span>
            <p className="font-black text-lg">{last.text}</p>
            <span className="ml-auto text-sm opacity-60">{new Date(last.ts).toLocaleTimeString()}</span>
          </div>
        ) : null
      })()}
    </div>
  )
}

export default function ScreenPage() { return <Suspense><ScreenInner /></Suspense> }
