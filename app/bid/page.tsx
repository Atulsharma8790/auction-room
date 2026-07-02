'use client'
import React, { useState, useEffect, useCallback, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { useAuction } from '@/hooks/useAuction'
import { Team, bidIncrement } from '@/lib/store'
import { ThemeToggle } from '@/components/ThemeToggle'
import { MandalaBackground } from '@/components/MandalaBackground'
import { Confetti } from '@/components/Confetti'
import { TimerSound } from '@/components/TimerSound'
import { SoldSound } from '@/components/SoldSound'

function BidInner() {
  const params       = useSearchParams()
  const rawRoom      = (params.get('room') ?? '').toUpperCase()
  const tcode        = params.get('tcode') ?? ''

  // Resolve room=AUTO by looking up the team code in the active rooms
  const [roomCode, setRoomCode] = useState(rawRoom !== 'AUTO' ? rawRoom : '')
  useEffect(() => {
    if (rawRoom !== 'AUTO' || !tcode) return
    fetch(`/api/lookup?tcode=${tcode}`)
      .then(r => r.json())
      .then(data => {
        if (data.roomCode) {
          setRoomCode(data.roomCode)
          window.history.replaceState({}, '', `/bid?room=${data.roomCode}&tcode=${tcode}`)
        } else {
          setRoomCode('NOTFOUND')
        }
      })
      .catch(() => setRoomCode('NOTFOUND'))
  }, [rawRoom, tcode])

  // ALL hooks at the very top — no hooks after any conditional return
  const { state, error, bid, action } = useAuction(roomCode)
  const [teamId, setTeamId]               = useState('')
  const [verified, setVerified]           = useState(false)
  const [verifyError, setVerifyError]     = useState('')
  const [bidMsg, setBidMsg]               = useState('')
  const [bidding, setBidding]             = useState(false)
  const [tab, setTab]                     = useState<'bid'|'squad'|'wishlist'>('bid')
  const [lastMsgId, setLastMsgId]         = useState('')
  const [notification, setNotification]  = useState<{text:string;id:string}|null>(null)
  const [soldConfetti, setSoldConfetti]     = useState(false)
  const [soundEnabled, setSoundEnabled]     = useState(true)
  const prevStatus = React.useRef<string>('')

  useEffect(() => {
    if (!tcode || !state) return
    const team = state.teams.find(t => t.joinCode === tcode.toUpperCase())
    if (team) { setTeamId(team.id); setVerified(true) }
    else setVerifyError('Invalid team code — link may be expired. Ask the auctioneer for a new link.')
  }, [tcode, state])

  useEffect(() => {
    if (!state) return
    const cur = state.players[state.currentPlayerIndex]
    const statusKey = cur ? `${cur.id}-${cur.status}` : ''
    if (cur?.status === 'sold' && prevStatus.current !== statusKey) {
      prevStatus.current = statusKey
      setSoldConfetti(true)
      setTimeout(() => setSoldConfetti(false), 200)
    }
  }, [state])

  useEffect(() => {
    if (!state || !teamId) return
    const msgs = state.messages ?? []
    if (!msgs.length) return
    const last = msgs[msgs.length - 1]
    if (last.id === lastMsgId) return
    if (last.toTeamId === null || last.toTeamId === teamId) {
      setLastMsgId(last.id)
      setNotification({ text: last.text, id: last.id })
      setTimeout(() => setNotification(n => n?.id === last.id ? null : n), 8000)
    }
  }, [state, lastMsgId, teamId])

  const toggleWish = useCallback((playerId: string) => {
    action({ type: 'TOGGLE_WISHLIST', teamId, playerId })
  }, [action, teamId])

  // ── Loading / error states ───────────────────────────────────────────────
  if (!state) return (
    <div className="min-h-screen flex items-center justify-center px-4">
      {error
        ? <div className="card p-10 text-center max-w-sm w-full">
            <div className="text-5xl mb-4">{error.includes('not found') ? '🔍' : '📡'}</div>
            <h2 className="text-xl font-black mb-2 text-red-400">{error.includes('not found') ? 'Room Not Found' : 'Connection Lost'}</h2>
            <p className="text-gray-500 text-sm mb-5">{error}</p>
            <div className="flex flex-col gap-2">
              <button className="btn-amber w-full py-3" onClick={() => window.location.href = '/'}>← Go Home</button>
              {!error.includes('not found') && <button className="btn-ghost w-full py-3" onClick={() => window.location.reload()}>🔄 Refresh</button>}
            </div>
          </div>
        : <div className="text-center">
            <div className="text-4xl mb-4 animate-pulse">🏏</div>
            <p className="text-gray-400 mb-3">Connecting to room <strong className="text-amber-400">{roomCode}</strong>…</p>
            <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"/>
          </div>}
    </div>
  )

  const { currency: cur, priceUnit: unit } = state.config
  const fmt = (n: number) => `${cur}${n}${unit}`

  if (!verified) return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="card p-8 w-full max-w-sm text-center">
        <div className="text-5xl mb-4">🔑</div>
        <h1 className="text-2xl font-black mb-1">Join Auction</h1>
        <p className="text-gray-500 text-sm mb-5">Room: <span className="text-amber-400 font-mono font-bold">{roomCode}</span></p>
        <a href={`/join?room=${roomCode}`} className="btn-amber inline-block w-full py-3">Enter Team Code →</a>
        <p className="text-gray-600 text-xs mt-3">Get your unique join link from the auctioneer.</p>
        {verifyError && <p className="text-red-400 text-sm mt-3">{verifyError}</p>}
      </div>
    </div>
  )

  const myTeam: Team|undefined = state.teams.find(t => t.id === teamId)
  if (!myTeam) return (
    <div className="min-h-screen flex items-center justify-center">
      <p className="text-red-400">Team not found. Try refreshing the page.</p>
    </div>
  )

  const curPlayer  = state.currentPlayerIndex >= 0 ? state.players[state.currentPlayerIndex] : undefined
  const curBidTeam = state.currentBidder ? state.teams.find(t => t.id === state.currentBidder) : undefined
  const iAmWinning = state.currentBidder === teamId
  const remaining  = myTeam.purse - myTeam.spent
  const inc        = curPlayer ? bidIncrement(state.currentBid) : 0
  const nextBid    = Math.round((state.currentBid + inc) * 100) / 100
  const canBid     = curPlayer?.status === 'in-auction' && state.config.bidMode !== 'auctioneer' && nextBid <= remaining && !iAmWinning && (!state.config.timerEnabled || state.timerActive)
  const mySquad    = state.players.filter(p => p.soldTo === teamId)
  const myWishlist = myTeam.wishlist

  async function placeBid() {
    setBidding(true); setBidMsg('')
    const res = await bid(teamId)
    setBidding(false)
    if (res.error) setBidMsg(res.error)
    else setBidMsg(`Bid placed: ${fmt(res.newBid)}`)
    setTimeout(() => setBidMsg(''), 3000)
  }

  if (state.phase === 'done') return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4">
      <div className="card p-10 text-center max-w-md w-full">
        <p className="text-4xl mb-4">🏆</p>
        <h1 className="text-2xl font-black mb-1">Auction Complete!</h1>
        <p className="text-gray-400 mb-2">{myTeam.name}</p>
        <p className="text-amber-400 font-bold text-lg mb-5">{fmt(remaining)} remaining · {mySquad.length} players</p>
        <div className="space-y-2">
          {mySquad.map(p => (
            <div key={p.id} className="flex justify-between bg-gray-800 rounded-xl px-4 py-3 text-sm">
              <span>{p.name} <span className="text-gray-500">({p.category})</span></span>
              <span className="text-amber-400">{fmt(p.soldPrice!)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )

  return (
    <div className="relative min-h-screen flex flex-col max-w-lg mx-auto px-4 py-3">
      <MandalaBackground />
      <Confetti trigger={soldConfetti} />
      <TimerSound seconds={state.timerSeconds} active={state.timerActive} enabled={soundEnabled} />
      <SoldSound trigger={soldConfetti} enabled={soundEnabled} />
      {/* Low purse warning stripe */}
      {remaining < myTeam.purse * 0.2 && myTeam.purse > 0 && (
        <div className="fixed top-0 inset-x-0 z-50 bg-red-500/90 text-white text-xs font-bold text-center py-1 animate-pulse">
          ⚠️ Low Purse! Only {fmt(remaining)} remaining
        </div>
      )}

      <header className="flex items-center justify-between mb-3 bg-gray-950/90 py-2 sticky top-0 z-10">
        <div>
          <p className="text-xs text-gray-500 font-semibold uppercase tracking-wide">Bidder View</p>
          <p className="font-black text-lg leading-tight">{myTeam.name}</p>
          <p className="text-xs text-gray-500">{myTeam.ownerName}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-right">
            <p className="text-xs text-gray-500">Purse Remaining</p>
            <p className={`font-black text-xl ${remaining < myTeam.purse*0.2 ? 'text-red-400 animate-pulse' : 'text-amber-400'}`}>{fmt(remaining)}</p>
            <p className="text-xs text-gray-500">{mySquad.length}/{myTeam.maxPlayers} · min {myTeam.minPlayers}</p>
          </div>
          <button onClick={() => setSoundEnabled(s => !s)} title="Toggle sounds" className="text-lg opacity-60 hover:opacity-100 transition-opacity">
            {soundEnabled ? '🔊' : '🔇'}
          </button>
          <ThemeToggle />
        </div>
      </header>

      {state.currentCategory && (
        <div className="text-center mb-3">
          <span className="text-xs font-bold bg-amber-500/10 border border-amber-500/30 text-amber-400 px-3 py-1 rounded-full">
            Now: {state.currentCategory}
          </span>
        </div>
      )}

      {state.phase === 'paused' && (
        <div className="card p-6 text-center mb-4">
          <p className="text-3xl mb-2">⏸</p>
          <p className="font-bold">Auction Paused</p>
          <p className="text-gray-400 text-sm mt-1">{state.pauseMessage}</p>
        </div>
      )}

      <div className="flex gap-1 bg-gray-900 rounded-xl p-1 mb-4">
        {([['bid','Live Bid'],['squad','My Squad'],['wishlist','Wishlist']] as const).map(([t,l]) => (
          <button key={t} onClick={() => setTab(t)}
            className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${tab===t?'bg-amber-500 text-gray-950':'text-gray-500 hover:text-gray-300'}`}>
            {l}{t==='squad'?` (${mySquad.length})`:t==='wishlist'?` (${myWishlist.length})`:''}
          </button>
        ))}
      </div>

      {tab === 'bid' && (
        <>
          {state.phase === 'setup' && (
            <div className="card p-8 text-center">
              <p className="text-3xl mb-2">⏳</p>
              <p className="text-gray-400">Waiting for auctioneer to start...</p>
            </div>
          )}

          {(state.phase === 'live' || state.phase === 'second-round') && curPlayer && curPlayer.status === 'in-auction' ? (
            <div className="card p-5 mb-4">
              <div className="flex items-center gap-4 mb-4">
                <div className="w-16 h-16 rounded-xl bg-gray-800 flex items-center justify-center text-3xl overflow-hidden shrink-0">
                  {curPlayer.photoUrl
                    ? <img src={curPlayer.photoUrl} alt={curPlayer.name} className="w-full h-full object-cover"/> // eslint-disable-line @next/next/no-img-element
                    : '🏏'}
                </div>
                <div className="flex-1">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-black text-xl">{curPlayer.name}</p>
                      <p className="text-sm text-gray-400">{curPlayer.category}{curPlayer.nationality ? ` · ${curPlayer.nationality}` : ''}</p>
                    </div>
                    <button onClick={() => toggleWish(curPlayer.id)}
                      className={`text-2xl leading-none ${myWishlist.includes(curPlayer.id) ? 'text-amber-400' : 'text-gray-600'}`}>
                      {myWishlist.includes(curPlayer.id) ? '★' : '☆'}
                    </button>
                  </div>
                  <div className="flex gap-3 text-xs text-gray-500 mt-1 flex-wrap">
                    {Object.entries(curPlayer.extraFields).slice(0,3).map(([k,v]) => (
                      <span key={k}>{k}: <strong className="text-gray-300">{v}</strong></span>
                    ))}
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">Base: {fmt(curPlayer.basePrice)}</p>
                </div>
              </div>

              <div className={`rounded-xl p-4 mb-4 text-center ${iAmWinning ? 'bg-green-900/30 border border-green-500/30' : 'bg-gray-800/60'}`}>
                <p className="text-4xl font-black text-amber-400">{fmt(state.currentBid)}</p>
                {iAmWinning
                  ? <p className="text-green-400 text-sm mt-1 font-semibold">✅ You&apos;re winning!</p>
                  : curBidTeam
                    ? <p className="text-gray-400 text-sm mt-1">{curBidTeam.name} is leading</p>
                    : <p className="text-gray-500 text-sm mt-1">No bids yet — be first!</p>}
                {state.config.timerEnabled && (
                  <p className={`text-xs mt-1 font-bold ${state.timerSeconds <= 5 ? 'text-red-400' : state.timerSeconds <= 10 ? 'text-amber-400' : 'text-gray-600'}`}>
                    ⏱ {state.timerSeconds}s
                  </p>
                )}
              </div>

              {state.config.bidMode === 'auctioneer'
                ? <p className="text-center text-gray-500 text-sm py-4">Bids are managed by the auctioneer</p>
                : (
                  <button className="btn-amber w-full text-lg py-5" onClick={placeBid} disabled={bidding || !canBid}>
                    {(!state.config.timerEnabled || state.timerActive) && !canBid ? `Can't bid — ${fmt(remaining)} remaining`
                      : !state.timerActive && state.config.timerEnabled ? '⏸ Waiting for timer to start'
                      : iAmWinning ? '✅ You have the highest bid'
                      : !canBid ? `Can't bid — ${fmt(remaining)} remaining`
                      : bidding ? 'Placing bid...'
                      : `🔨 BID ${fmt(nextBid)}`}
                  </button>
                )}
              {bidMsg && (
                <p className={`text-center text-sm mt-2 ${bidMsg.includes('Error')||bidMsg.includes("Can't")||bidMsg.includes('Insufficient') ? 'text-red-400' : 'text-green-400'}`}>
                  {bidMsg}
                </p>
              )}
            </div>
          ) : (state.phase === 'live' || state.phase === 'second-round') ? (
            <div className="card p-8 text-center">
              <p className="text-gray-400">⏳ Waiting for next player...</p>
            </div>
          ) : null}

          <div className="card p-4">
            <p className="label mb-3">All Teams</p>
            {state.teams.map(t => {
              const rem = t.purse - t.spent
              return (
                <div key={t.id} className={`flex justify-between text-sm py-1.5 ${
                  t.id===teamId ? 'text-amber-400 font-bold'
                  : t.id===state.currentBidder ? 'text-green-400'
                  : 'text-gray-400'}`}>
                  <span>{t.name}{t.id===teamId ? ' (you)' : ''}</span>
                  <span>{fmt(rem)} · {t.players.length}p</span>
                </div>
              )
            })}
          </div>
        </>
      )}

      {tab === 'squad' && (
        <div className="space-y-3">
          {mySquad.length === 0
            ? <div className="card p-8 text-center"><p className="text-gray-500">No players acquired yet</p></div>
            : mySquad.map(p => (
              <div key={p.id} className="card p-4 flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-gray-800 flex items-center justify-center text-2xl overflow-hidden shrink-0">
                  {p.photoUrl ? <img src={p.photoUrl} alt={p.name} className="w-full h-full object-cover"/> : '🏏'} {/* eslint-disable-line @next/next/no-img-element */}
                </div>
                <div className="flex-1">
                  <p className="font-bold">{p.name}</p>
                  <p className="text-xs text-gray-500">{p.category}{p.nationality ? ` · ${p.nationality}` : ''}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-amber-400 font-bold">{fmt(p.soldPrice!)}</p>
                  <p className="text-xs text-gray-600">Base: {fmt(p.basePrice)}</p>
                </div>
              </div>
            ))}
          <div className="card p-4 flex justify-between text-sm font-semibold">
            <span className="text-gray-400">Total spent</span>
            <span className="text-amber-400">{fmt(myTeam.spent)}</span>
          </div>
        </div>
      )}

      {tab === 'wishlist' && (
        <div className="space-y-2">
          <p className="text-gray-500 text-xs mb-2">Tap ★ on any player to bookmark them</p>
          {myWishlist.length === 0
            ? <div className="card p-8 text-center"><p className="text-gray-500">No players bookmarked yet</p></div>
            : state.players.filter(p => myWishlist.includes(p.id)).map(p => (
              <div key={p.id} className={`card p-3 flex items-center gap-3 ${p.status==='sold'&&p.soldTo!==teamId?'opacity-50':''}`}>
                <div className="flex-1">
                  <p className="font-semibold text-sm">{p.name} <span className="text-gray-500 text-xs">({p.category})</span></p>
                  <p className="text-xs text-gray-600">Base: {fmt(p.basePrice)}</p>
                </div>
                <div className="flex items-center gap-2">
                  {p.status==='sold' && p.soldTo===teamId && <span className="badge bg-green-500/20 text-green-400">Yours!</span>}
                  {p.status==='sold' && p.soldTo!==teamId && <span className="badge bg-gray-700 text-gray-500">Sold</span>}
                  {p.status==='unsold' && <span className="badge bg-blue-500/20 text-blue-400">Available</span>}
                  <button onClick={() => toggleWish(p.id)} className="text-amber-400 text-xl">★</button>
                </div>
              </div>
            ))}
        </div>
      )}

      {notification && (
        <div className="fixed bottom-6 left-4 right-4 z-50 bg-amber-500 text-gray-950 rounded-2xl p-4 shadow-2xl flex items-start gap-3 animate-in slide-in-from-bottom-4">
          <span className="text-xl shrink-0">📢</span>
          <div className="flex-1">
            <p className="font-black text-sm mb-0.5">Message from Auctioneer</p>
            <p className="text-sm">{notification.text}</p>
          </div>
          <button className="text-gray-800 font-bold text-xl leading-none" onClick={() => setNotification(null)}>×</button>
        </div>
      )}
      <footer className="text-center py-6 mt-4">
        <p className="text-gray-600 text-xs">Developed by <span className="text-amber-400">Atul Sharma</span></p>
      </footer>
    </div>
  )
}

export default function BidPage() { return <Suspense><BidInner /></Suspense> }
