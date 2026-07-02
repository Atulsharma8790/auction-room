'use client'
import { useEffect, useState, useRef, useCallback, Suspense } from 'react'
import { ThemeToggle } from '@/components/ThemeToggle'
import { MandalaBackground } from '@/components/MandalaBackground'
import { Confetti } from '@/components/Confetti'
import { useSearchParams } from 'next/navigation'
import { useAuction } from '@/hooks/useAuction'
import { Player, Team, bidIncrement, skippedPlayers } from '@/lib/store'
import { TimerSound } from '@/components/TimerSound'
import { SoldSound } from '@/components/SoldSound'

function cat(role: string) {
  if (role === 'Batter') return 'bg-blue-500/20 text-blue-300'
  if (role === 'Bowler') return 'bg-green-500/20 text-green-300'
  if (role === 'All-Rounder') return 'bg-purple-500/20 text-purple-300'
  if (role === 'Wicket-Keeper') return 'bg-amber-500/20 text-amber-300'
  return 'bg-gray-500/20 text-gray-300'
}

function Timer({ seconds, total, active }: { seconds: number; total: number; active: boolean }) {
  const pct = (seconds / total) * 100
  const color = seconds <= 5 ? '#EF4444' : seconds <= 10 ? '#F59E0B' : '#22C55E'
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative w-16 h-16">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="27" fill="none" stroke="#1F2937" strokeWidth="6"/>
          <circle cx="32" cy="32" r="27" fill="none" stroke={color} strokeWidth="6"
            strokeDasharray={`${2*Math.PI*27}`} strokeDashoffset={`${2*Math.PI*27*(1-pct/100)}`}
            style={{transition:'stroke-dashoffset 0.9s linear,stroke 0.3s'}}/>
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-xl font-black" style={{color}}>{seconds}</span>
        </div>
      </div>
      <span className="text-xs text-gray-500">{active?'live':'paused'}</span>
    </div>
  )
}

type SellModal = { open: boolean; teamId: string; price: string }
type EditModal = { open: boolean; playerId: string; teamId: string; price: string }
type PauseModal = { open: boolean; message: string }

function AuctioneerInner() {
  const params   = useSearchParams()
  const rawRoom  = (params.get('room') ?? '').toUpperCase()
  const acode    = params.get('acode') ?? params.get('code') ?? ''

  // If only `?code=` provided (legacy link), look up room via the lookup API
  const [roomCode, setRoomCode] = useState(rawRoom || '')
  useEffect(() => {
    if (rawRoom) return  // already have the room
    const code = (params.get('code') ?? params.get('acode') ?? '').toUpperCase()
    if (!code) return
    fetch(`/api/lookup?tcode=${code}`)
      .then(r => r.json())
      .then(data => {
        if (data.roomCode) {
          setRoomCode(data.roomCode)
          window.history.replaceState({}, '', `/auctioneer?room=${data.roomCode}&acode=${code}`)
        }
      })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const { state, error, action } = useAuction(roomCode)
  const timerRef = useRef<ReturnType<typeof setInterval>|null>(null)

  const [sellModal, setSellModal]   = useState<SellModal>({ open: false, teamId: '', price: '' })
  const [editModal, setEditModal]   = useState<EditModal>({ open: false, playerId: '', teamId: '', price: '' })
  const [pauseModal, setPauseModal] = useState<PauseModal>({ open: false, message: '' })
  const [endConfirm, setEndConfirm] = useState(false)
  const [tab, setTab] = useState<'queue'|'teams'|'skipped'|'msg'|'info'>('queue')
  const [msgText, setMsgText] = useState('')
  const [msgTeam, setMsgTeam] = useState<string|null>(null)
  const [msgSending, setMsgSending] = useState(false)
  const [showInfo, setShowInfo] = useState(false)
  const [regenTeamId, setRegenTeamId] = useState<string|null>(null)
  const [confetti, setConfetti]         = useState(false)
  const [soldTrigger, setSoldTrigger]   = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [notePlayerId, setNotePlayerId] = useState<string|null>(null)
  const [noteText, setNoteText]         = useState('')
  const [spinning, setSpinning]     = useState(false)   // slot-machine reveal active
  const [spinName, setSpinName]     = useState('')       // name shown during spin
  const spinRef = useRef<ReturnType<typeof setTimeout>|null>(null)
  const [copiedKey, setCopiedKey] = useState<string|null>(null)

  function copyText(text: string, key: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedKey(key); setTimeout(() => setCopiedKey(null), 2000)
    })
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  async function regenCode(teamId: string) {
    setRegenTeamId(teamId)
    await act('REGEN_JOIN_CODE', { teamId })
    setRegenTeamId(null)
  }

  async function sendJoinLink(teamId: string | null) {
    // Send all or one team's join link via the message system
    if (teamId) {
      const team = state?.teams.find(t => t.id === teamId)
      if (!team) return
      const link = `${origin}/bid?room=${roomCode}&tcode=${team.joinCode}`
      await act('SEND_MESSAGE', { text: `Your join link: ${link}`, toTeamId: teamId })
    } else {
      // Broadcast all links
      const lines = state?.teams.map(t => `${t.name}: ${origin}/bid?room=${roomCode}&tcode=${t.joinCode}`).join('  |  ')
      await act('SEND_MESSAGE', { text: `Join links — ${lines}`, toTeamId: null })
    }
  }

  // Slot-machine reveal: cycle through random unsold player names, land on actual next
  async function spinAndReveal() {
    if (!state) return
    const pool = state.players.filter(p =>
      p.status === 'unsold' && (!state.currentCategory || p.category === state.currentCategory)
    )
    if (pool.length === 0) return

    setSpinning(true)
    // Rapid cycling — intervals slow down over 2.5 seconds
    const intervals = [
      60,60,60,70,70,80,80,100,110,130,150,180,220,280,350,450
    ]
    let idx = 0
    const cycle = () => {
      const rnd = pool[Math.floor(Math.random() * pool.length)]
      setSpinName(rnd.name)
      idx++
      if (idx < intervals.length) {
        spinRef.current = setTimeout(cycle, intervals[idx])
      } else {
        // Final reveal — fire the actual action
        setTimeout(async () => {
          setSpinning(false)
          await act('NEXT_PLAYER')
        }, 350)
      }
    }
    spinRef.current = setTimeout(cycle, intervals[0])
  }

  const timerActive = state?.timerActive
  const timerEnabled = state?.config.timerEnabled
  const act = useCallback((type: string, extra?: Record<string, unknown>) => action({ type, ...extra }), [action])

  useEffect(() => {
    if (!timerEnabled || !timerActive) {
      if (timerRef.current) clearInterval(timerRef.current)
      timerRef.current = null; return
    }
    if (timerRef.current) return
    timerRef.current = setInterval(() => act('TICK'), 1000)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [timerActive, timerEnabled, act])

  // Auto-advance: fire NEXT_PLAYER after configured delay post-sale/skip
  const autoAdvanceRef = useRef<ReturnType<typeof setTimeout>|null>(null)
  const lastAutoStatus = useRef<string>('')
  useEffect(() => {
    if (!state || state.config.autoAdvanceSecs === 0) return
    const cur = state.players[state.currentPlayerIndex]
    if (!cur) return
    const key = `${cur.id}-${cur.status}`
    if ((cur.status === 'sold' || cur.status === 'skipped') && lastAutoStatus.current !== key) {
      lastAutoStatus.current = key
      if (autoAdvanceRef.current) clearTimeout(autoAdvanceRef.current)
      autoAdvanceRef.current = setTimeout(() => { spinAndReveal() }, state.config.autoAdvanceSecs * 1000)
    }
    return () => { if (autoAdvanceRef.current) clearTimeout(autoAdvanceRef.current) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  if (!state) return <div className="min-h-screen flex items-center justify-center"><p className="text-gray-400">{error||'Connecting...'}</p></div>

  // Verify auctioneer code
  if (acode && acode !== state.auctioneerCode) {
    return <div className="min-h-screen flex items-center justify-center"><p className="text-red-400">Invalid auctioneer code.</p></div>
  }

  const { currency: cur, priceUnit: unit } = state.config
  const fmt = (n: number) => `${cur}${n}${unit}`

  const curPlayer: Player|undefined = state.currentPlayerIndex >= 0 ? state.players[state.currentPlayerIndex] : undefined
  const curBidTeam: Team|undefined  = state.currentBidder ? state.teams.find(t => t.id === state.currentBidder) : undefined
  const soldCount   = state.players.filter(p => p.status === 'sold').length
  const skipped     = skippedPlayers(state)
  const nextBid     = Math.round((state.currentBid + bidIncrement(state.currentBid)) * 100) / 100

  function exportCSV() {
    if (!state) return
    const rows = [['Player','Category','Base Price','Sold Price','Team','Owner']]
    state.players.forEach(p => {
      const team = p.soldTo ? state.teams.find(t => t.id === p.soldTo) : null
      rows.push([p.name, p.category, String(p.basePrice), p.soldPrice ? String(p.soldPrice) : 'Unsold', team?.name ?? '', team?.ownerName ?? ''])
    })
    const csv = rows.map(r => r.map(c=>`"${c}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv],{type:'text/csv'}))
    a.download = `auction-results-${roomCode}.csv`; a.click()
  }

  const undoWindowOpen = state?.lastUndo && Date.now() - state.lastUndo.ts < 60000

  return (
    <div className="relative min-h-screen flex flex-col">
      <MandalaBackground />
      <Confetti trigger={confetti} />
      <TimerSound seconds={state?.timerSeconds ?? 0} active={state?.timerActive ?? false} enabled={soundEnabled} />
      <SoldSound trigger={soldTrigger} enabled={soundEnabled} />
      {/* Header */}
      <header className="border-b border-gray-800 bg-gray-950/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div>
            <p className="text-xs text-gray-500 font-semibold uppercase tracking-widest">Auctioneer Panel</p>
            <span className="text-lg font-black">🔨 Auction Room</span>
          </div>
            <span className="text-xs font-mono bg-amber-500/10 border border-amber-500/30 text-amber-400 px-2 py-0.5 rounded-full">{roomCode}</span>
            <span className={`badge text-xs ${state.phase==='live'?'bg-green-500/20 text-green-400':state.phase==='paused'?'bg-yellow-500/20 text-yellow-400':state.phase==='done'?'bg-gray-700 text-gray-400':state.phase==='second-round'?'bg-blue-500/20 text-blue-400':'bg-yellow-500/20 text-yellow-400'}`}>
              {state.phase.toUpperCase().replace('-',' ')}
            </span>
          </div>
          <div className="flex items-center gap-3 text-sm text-gray-400">
            <span>✅ {soldCount} sold</span>
            <span>⏩ {skipped.length} skipped</span>
            <span>⏳ {state.players.filter(p=>p.status==='unsold').length} left</span>
            {state.phase === 'live' && <button className="btn-ghost text-xs py-1.5" onClick={() => setPauseModal({open:true,message:''})}>⏸ Pause</button>}
            {state.phase === 'paused' && <button className="btn-ghost text-xs py-1.5" onClick={() => act('RESUME_AUCTION')}>▶ Resume</button>}
            {(state.phase === 'live' || state.phase === 'second-round') && (
              <button className="bg-red-900/50 hover:bg-red-800 text-red-300 text-xs font-semibold px-3 py-1.5 rounded-lg" onClick={() => setEndConfirm(true)}>⏹ End Auction</button>
            )}
            {state.phase === 'done' && <button className="btn-ghost text-xs" onClick={exportCSV}>⬇ Export CSV</button>}
            <button onClick={() => setSoundEnabled(s => !s)} title="Toggle sounds" className="text-lg opacity-60 hover:opacity-100 transition-opacity">{soundEnabled ? '🔊' : '🔇'}</button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Pause overlay */}
      {state.phase === 'paused' && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-40">
          <div className="card p-8 text-center max-w-md">
            <p className="text-4xl mb-4">⏸</p>
            <h2 className="text-2xl font-black mb-2">Auction Paused</h2>
            <p className="text-gray-400 mb-6">{state.pauseMessage}</p>
            <button className="btn-amber px-8 py-3" onClick={() => act('RESUME_AUCTION')}>▶ Resume Auction</button>
          </div>
        </div>
      )}

      {/* End confirm modal */}
      {endConfirm && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-40">
          <div className="card p-8 text-center max-w-sm">
            <p className="text-3xl mb-3">⏹</p>
            <h2 className="text-xl font-black mb-2">End Auction?</h2>
            <p className="text-gray-400 text-sm mb-6">This will close all bidder and screen views. Export your results before ending.</p>
            <div className="flex gap-3 justify-center">
              <button className="btn-ghost" onClick={() => setEndConfirm(false)}>Cancel</button>
              <button className="btn-danger" onClick={() => { act('END_AUCTION'); setEndConfirm(false) }}>Yes, End Auction</button>
            </div>
          </div>
        </div>
      )}

      {/* Pause message modal */}
      {pauseModal.open && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-40">
          <div className="card p-8 max-w-sm w-full">
            <h2 className="font-black text-lg mb-4">Pause Auction</h2>
            <input className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm mb-4 focus:outline-none focus:border-amber-500"
              placeholder="Message to display (e.g. 'Lunch break — 15 min')"
              value={pauseModal.message}
              onChange={e => setPauseModal(m => ({...m,message:e.target.value}))} />
            <div className="flex gap-3">
              <button className="btn-ghost flex-1" onClick={() => setPauseModal({open:false,message:''})}>Cancel</button>
              <button className="btn-amber flex-1" onClick={() => { act('PAUSE_AUCTION', {message: pauseModal.message || 'Short break'}); setPauseModal({open:false,message:''}) }}>⏸ Pause</button>
            </div>
          </div>
        </div>
      )}

      {/* Manual sell modal */}
      {sellModal.open && curPlayer && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-40">
          <div className="card p-8 max-w-sm w-full">
            <h2 className="font-black text-lg mb-1">🔨 Sell: {curPlayer.name}</h2>
            <p className="text-gray-500 text-sm mb-5">Base: {fmt(curPlayer.basePrice)} · Current bid: {fmt(state.currentBid)}</p>
            <label className="label mb-2 block">Sell To (Team)</label>
            <select className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm mb-4 focus:outline-none focus:border-amber-500"
              value={sellModal.teamId} onChange={e => setSellModal(m => ({...m,teamId:e.target.value}))}>
              <option value="">— Select team —</option>
              {state.teams.map(t => <option key={t.id} value={t.id}>{t.name} ({fmt(t.purse-t.spent)} left)</option>)}
            </select>
            <label className="label mb-2 block">Final Price</label>
            <input className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm mb-5 focus:outline-none focus:border-amber-500"
              type="number" placeholder={String(state.currentBid)}
              value={sellModal.price} onChange={e => setSellModal(m => ({...m,price:e.target.value}))} />
            <div className="flex gap-3">
              <button className="btn-ghost flex-1" onClick={() => setSellModal({open:false,teamId:'',price:''})}>Cancel</button>
              <button className="flex-1 bg-green-600 hover:bg-green-500 text-white font-bold rounded-xl px-5 py-3 transition-all"
                disabled={!sellModal.teamId}
                onClick={() => {
  act('MANUAL_SELL', { teamId: sellModal.teamId, price: parseFloat(sellModal.price)||state.currentBid }); setConfetti(true); setSoldTrigger(t=>!t); setTimeout(()=>setConfetti(false),3500)
                  setSellModal({open:false,teamId:'',price:''})
                }}>
                🔨 Confirm Sold
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auctioneer note modal */}
      {notePlayerId && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-40">
          <div className="card p-8 max-w-sm w-full">
            <h2 className="font-black text-lg mb-1">📝 Private Note</h2>
            <p className="text-gray-500 text-xs mb-4">Only visible in the auctioneer panel</p>
            <textarea className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm mb-4 focus:outline-none focus:border-amber-500 resize-none" rows={4}
              placeholder="Scouting info, flag, or reminder…"
              value={noteText} onChange={e => setNoteText(e.target.value)} />
            <div className="flex gap-3">
              <button className="btn-ghost flex-1" onClick={() => { setNotePlayerId(null); setNoteText('') }}>Cancel</button>
              <button className="btn-amber flex-1" onClick={() => {
                act('SET_NOTE', { playerId: notePlayerId, note: noteText })
                setNotePlayerId(null); setNoteText('')
              }}>Save Note</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit sale modal */}
      {editModal.open && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-40">
          <div className="card p-8 max-w-sm w-full">
            <h2 className="font-black text-lg mb-4">✏️ Edit Sale</h2>
            <label className="label mb-2 block">Team</label>
            <select className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm mb-4 focus:outline-none focus:border-amber-500"
              value={editModal.teamId} onChange={e => setEditModal(m => ({...m,teamId:e.target.value}))}>
              <option value="">— Select team —</option>
              {state.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <label className="label mb-2 block">Sold Price</label>
            <input className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm mb-5 focus:outline-none focus:border-amber-500"
              type="number" value={editModal.price} onChange={e => setEditModal(m => ({...m,price:e.target.value}))} />
            <div className="flex gap-3">
              <button className="btn-ghost flex-1" onClick={() => setEditModal({open:false,playerId:'',teamId:'',price:''})}>Cancel</button>
              <button className="btn-amber flex-1" onClick={() => {
                act('EDIT_SALE', { playerId: editModal.playerId, teamId: editModal.teamId, price: parseFloat(editModal.price) })
                setEditModal({open:false,playerId:'',teamId:'',price:''})
              }}>Save Changes</button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-1 max-w-7xl mx-auto w-full px-4 py-5 gap-5">
        {/* Left: main control */}
        <div className="flex-1 flex flex-col gap-4">

          {/* Setup phase */}
          {state.phase === 'setup' && (
            <div className="card p-8 text-center">
              <h2 className="text-2xl font-black mb-2">Room Ready!</h2>
              <div className="text-4xl font-mono font-black text-amber-400 tracking-widest mb-4">{roomCode}</div>
              <div className="flex gap-3 justify-center flex-wrap mb-6">
                <a href={`/screen?room=${roomCode}`} target="_blank" className="btn-ghost text-sm">📺 Open Big Screen</a>
              </div>
              <div className="text-left mb-5 card p-4">
                <p className="label mb-2">Team Codes</p>
                {state.teams.map(t => (
                  <div key={t.id} className="flex justify-between py-1 text-sm">
                    <span className="text-gray-400">{t.name}</span>
                    <span className="font-mono font-bold text-amber-400">{t.joinCode}</span>
                  </div>
                ))}
              </div>
              <button className="btn-amber px-10 py-4 text-lg" onClick={() => act('START_AUCTION')}>🚀 Start Auction</button>
            </div>
          )}

          {/* Done phase */}
          {state.phase === 'done' && (
            <div className="card p-8 text-center">
              <p className="text-4xl mb-3">🏆</p>
              <h2 className="text-2xl font-black mb-2">Auction Complete!</h2>
              <p className="text-gray-400 mb-4">{soldCount} players sold · {skipped.length} unsold</p>
              <button className="btn-amber px-8 py-3" onClick={exportCSV}>⬇ Export Results CSV</button>
            </div>
          )}

          {/* Live / second-round phase */}
          {(state.phase === 'live' || state.phase === 'second-round') && (
            <>
              {/* Category filter */}
              <div className="card p-3 flex gap-2 items-center flex-wrap">
                <p className="label mr-2">Category:</p>
                <button onClick={() => act('SET_CATEGORY', {category: null})}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${!state.currentCategory ? 'bg-amber-500 text-gray-950' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>
                  All
                </button>
                {state.categories.map(c => (
                  <button key={c} onClick={() => act('SET_CATEGORY', {category: c})}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${state.currentCategory === c ? 'bg-amber-500 text-gray-950' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>
                    {c}
                  </button>
                ))}
              </div>

              {/* Current player */}
              {curPlayer && curPlayer.status === 'in-auction' ? (
                <div className="card p-5">
                  <div className="flex items-start gap-5">
                    <div className="w-20 h-20 rounded-2xl bg-gray-800 flex items-center justify-center overflow-hidden text-4xl shrink-0">
                      {curPlayer.photoUrl
                        ? <img src={curPlayer.photoUrl} alt={curPlayer.name} className="w-full h-full object-cover"/>  // eslint-disable-line @next/next/no-img-element
                        : '🏏'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <h2 className="text-xl font-black">{curPlayer.name}</h2>
                        <span className={`badge ${cat(curPlayer.category)}`}>{curPlayer.category}</span>
                        {curPlayer.nationality && <span className="badge bg-gray-700 text-gray-300">{curPlayer.nationality}</span>}
                      </div>
                      <div className="flex gap-4 text-xs text-gray-400 flex-wrap">
                        {Object.entries(curPlayer.extraFields).slice(0,4).map(([k,v]) => (
                          <span key={k}>{k}: <strong className="text-white">{v}</strong></span>
                        ))}
                      </div>
                      <p className="text-gray-500 text-sm mt-1">Base: <span className="text-amber-400 font-bold">{curPlayer.reservedBase && !state.currentBidder ? '🔒 Hidden' : fmt(curPlayer.basePrice)}</span></p>
                      {curPlayer.auctioneerNote && (
                        <p className="text-xs text-blue-400 mt-1 italic">📝 {curPlayer.auctioneerNote}</p>
                      )}
                    </div>
                    {state.config.timerEnabled && (
                      <Timer seconds={state.timerSeconds} total={state.config.timerDuration} active={state.timerActive} />
                    )}
                  </div>

                  {/* Bid display */}
                  <div className="mt-4 p-4 bg-gray-800/60 rounded-xl flex items-center justify-between">
                    <div>
                      <p className="label mb-1">Current Bid</p>
                      <p className="text-3xl font-black text-amber-400">{fmt(state.currentBid)}</p>
                      {curBidTeam
                        ? <p className="text-sm text-gray-400 mt-0.5">→ <strong className="text-white">{curBidTeam.name}</strong> ({curBidTeam.ownerName})</p>
                        : <p className="text-sm text-gray-500 mt-0.5">No bids yet</p>}
                      <p className="text-xs text-gray-600 mt-1">Next increment: +{fmt(bidIncrement(state.currentBid))} → {fmt(nextBid)}</p>
                    </div>
                    {/* Auctioneer bid buttons — always shown regardless of bidMode */}
                    <div className="flex flex-col gap-2 items-end">
                      <p className="text-xs text-gray-600 mb-1">Auctioneer bid</p>
                      <div className="flex gap-2 flex-wrap justify-end">
                        {/* Quick bid on behalf of teams */}
                        {state.teams.map(t => {
                          const rem = t.purse - t.spent
                          const canAfford = nextBid <= rem
                          return (
                            <button key={t.id} disabled={!canAfford || t.id === state.currentBidder}
                              onClick={() => act('INCREMENT_BID', {teamId: t.id})}
                              className={`text-xs px-2 py-1 rounded-lg font-semibold transition-all ${t.id === state.currentBidder ? 'bg-green-600/30 text-green-400 border border-green-600/40' : canAfford ? 'bg-gray-700 hover:bg-amber-500/20 hover:text-amber-400 text-gray-300' : 'opacity-30 bg-gray-800 text-gray-600 cursor-not-allowed'}`}>
                              {t.name.split(' ').slice(0,1).join('')}
                            </button>
                          )
                        })}
                        <button onClick={() => act('INCREMENT_BID', {})}
                          className="bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs px-3 py-1 rounded-lg font-bold hover:bg-amber-500/20 transition-all">
                          +{fmt(bidIncrement(state.currentBid))}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Player flags row */}
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <button onClick={() => act('TOGGLE_MARQUEE', {playerId: curPlayer.id})}
                      className={`px-2.5 py-1 rounded-lg font-bold transition-all ${curPlayer.isMarquee ? 'bg-amber-500 text-black' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>
                      ⭐ {curPlayer.isMarquee ? 'Marquee' : 'Mark Marquee'}
                    </button>
                    <button onClick={() => act('TOGGLE_RESERVE', {playerId: curPlayer.id})}
                      className={`px-2.5 py-1 rounded-lg font-bold transition-all ${curPlayer.reservedBase ? 'bg-purple-600 text-white' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>
                      🔒 {curPlayer.reservedBase ? 'Base Hidden' : 'Hide Base'}
                    </button>
                    <button onClick={() => { setNotePlayerId(curPlayer.id); setNoteText(curPlayer.auctioneerNote ?? '') }}
                      className={`px-2.5 py-1 rounded-lg font-bold transition-all ${curPlayer.auctioneerNote ? 'bg-blue-600/30 text-blue-300 border border-blue-500/40' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>
                      📝 {curPlayer.auctioneerNote ? 'Note ✓' : 'Add Note'}
                    </button>
                    {state.teams.map(t => (
                      <button key={t.id} onClick={() => act('BLOCK_TEAM', {teamId: t.id})}
                        title={`${t.blockedForCurrent ? 'Unblock' : 'Block'} ${t.name}`}
                        className={`px-2 py-1 rounded-lg font-bold transition-all text-[10px] ${t.blockedForCurrent ? 'bg-red-600/30 text-red-300 border border-red-500/30' : 'bg-gray-800/50 text-gray-600 hover:bg-gray-700'}`}>
                        {t.blockedForCurrent ? '🚫' : '👁'} {t.name.split(' ')[0]}
                      </button>
                    ))}
                  </div>

                  {/* Bid log for current player */}
                  {state.bidLog && state.bidLog.length > 0 && (
                    <div className="mt-3 bg-gray-800/40 rounded-xl p-3">
                      <p className="text-xs text-gray-600 mb-2">Bid log ({state.bidLog.length} bids)</p>
                      <div className="flex flex-wrap gap-1.5">
                        {[...state.bidLog].reverse().slice(0,5).map((b, i) => (
                          <span key={i} className={`text-xs px-2 py-0.5 rounded-full ${i===0?'bg-amber-500/20 text-amber-300 border border-amber-500/30':'bg-gray-700 text-gray-400'}`}>
                            {b.teamName}: {fmt(b.amount)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Controls */}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {state.config.timerEnabled && !state.timerActive && (
                      <button className="btn-amber" onClick={() => act('START_BID')}>▶ Start Timer</button>
                    )}
                    {state.config.timerEnabled && state.timerActive && (
                      <button className="btn-ghost" onClick={() => act('PAUSE_TIMER')}>⏸ Pause Timer</button>
                    )}
                    {state.config.timerEnabled && !state.timerActive && state.timerSeconds < state.config.timerDuration && (
                      <button className="btn-ghost" onClick={() => act('RESUME_TIMER')}>▶ Resume Timer</button>
                    )}
                    <button
                      className={`font-bold rounded-xl px-5 py-3 transition-all ${curBidTeam ? 'bg-green-600 hover:bg-green-500 text-white' : 'bg-gray-700 text-gray-500 cursor-pointer'}`}
                      onClick={async () => { if (curBidTeam) { await act('HAMMER'); setConfetti(true); setSoldTrigger(t=>!t); setTimeout(()=>setConfetti(false),3500) } else setSellModal({open:true, teamId:'', price:String(state.currentBid)}) }}>
                      🔨 {curBidTeam ? `Sold! → ${curBidTeam.name}` : 'Manual Sell...'}
                    </button>
                    <button className="btn-ghost" onClick={() => setSellModal({open:true,teamId:'',price:String(state.currentBid)})}>
                      ✏️ Sell to...
                    </button>
                    <button className="btn-danger" onClick={() => act('SKIP')}>⏭ Skip / Unsold</button>
                  </div>
                  {/* Undo hammer */}
                  {undoWindowOpen && (
                    <div className="mt-2 flex items-center gap-2 bg-orange-900/20 border border-orange-500/30 rounded-xl px-4 py-2">
                      <span className="text-orange-400 text-xs flex-1">↩ Undo last hammer? (60s window)</span>
                      <button className="text-xs bg-orange-600/30 hover:bg-orange-600/50 text-orange-300 px-3 py-1.5 rounded-lg font-bold transition-all" onClick={() => act('UNDO_HAMMER')}>Undo 🔄</button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="card p-8 text-center">
                  <p className="text-gray-400 mb-5">{state.currentCategory ? `Category: ${state.currentCategory}` : 'All players'}</p>
                  {spinning ? (
                    <div className="mb-5">
                      <p className="text-xs text-gray-500 mb-2 tracking-widest uppercase">Drawing...</p>
                      <div className="relative overflow-hidden rounded-2xl bg-gray-800 border border-amber-500/40 px-8 py-5">
                        <div className="absolute inset-x-0 top-0 h-8 bg-gradient-to-b from-gray-800 to-transparent z-10"/>
                        <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-gray-800 to-transparent z-10"/>
                        <p className="text-3xl font-black text-amber-400 transition-all duration-75 animate-pulse">
                          {spinName}
                        </p>
                      </div>
                      <div className="flex justify-center gap-1 mt-3">
                        {[0,1,2].map(i => (
                          <div key={i} className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-bounce" style={{animationDelay:`${i*0.15}s`}}/>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-gray-600 text-sm mb-5">
                      {state.players.filter(p=>p.status==='unsold'&&(!state.currentCategory||p.category===state.currentCategory)).length} players remaining
                    </p>
                  )}
                  <button
                    disabled={spinning}
                    className={`px-10 py-4 text-base font-black rounded-2xl transition-all ${spinning ? 'bg-gray-700 text-gray-500 cursor-wait' : 'btn-amber hover:scale-105 active:scale-95 shadow-lg shadow-amber-500/20'}`}
                    onClick={spinAndReveal}>
                    {spinning ? '🎰 Drawing...' : state.currentPlayerIndex === -1 ? '🎰 Draw First Player' : '🎰 Draw Next Player'}
                  </button>
                </div>
              )}

              {/* Next player button */}
              {curPlayer && (curPlayer.status === 'sold' || curPlayer.status === 'skipped') && (
                <div className="space-y-2">
                  {undoWindowOpen && (
                    <div className="flex items-center gap-2 bg-orange-900/20 border border-orange-500/30 rounded-2xl px-4 py-3">
                      <span className="text-orange-400 text-sm flex-1">↩ Undo last sale? ({curPlayer.status === 'sold' ? `${state.teams.find(t=>t.id===curPlayer.soldTo)?.name} · ${fmt(curPlayer.soldPrice??0)}` : 'skipped'})</span>
                      <button className="text-sm bg-orange-600/30 hover:bg-orange-600/50 text-orange-300 px-4 py-2 rounded-xl font-bold transition-all" onClick={() => act('UNDO_HAMMER')}>Undo 🔄</button>
                    </div>
                  )}
                  <button disabled={spinning}
                    className={`w-full py-4 font-black rounded-2xl transition-all text-base ${spinning ? 'bg-gray-700 text-gray-500 cursor-wait' : 'btn-amber hover:scale-[1.02] shadow-lg shadow-amber-500/20'}`}
                    onClick={spinAndReveal}>
                    {spinning ? '🎰 Drawing...' : '🎰 Draw Next Player →'}
                  </button>
                </div>
              )}

              {/* Second round prompt */}
              {skipped.length > 0 && state.players.filter(p=>p.status==='unsold'&&(!state.currentCategory||p.category===state.currentCategory)).length === 0 && (
                <div className="card p-5 border-blue-500/30">
                  <p className="font-bold text-blue-300 mb-2">🔄 {skipped.length} Skipped Players</p>
                  <p className="text-gray-400 text-sm mb-3">Start a second round to re-auction unsold players.</p>
                  <button className="bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl px-5 py-2 transition-all" onClick={() => act('START_SECOND_ROUND')}>
                    🔄 Start Second Round
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Right: tabs for queue / teams / skipped */}
        <div className="w-80 shrink-0 flex flex-col gap-3">
          {/* Tab switcher */}
          <div className="flex gap-1 bg-gray-900 rounded-xl p-1">
            {([['queue','Queue'],['teams','Teams'],['skipped','Skipped'],['msg','📢 Msg'],['info','ℹ️ Info']] as const).map(([t,l]) => (
              <button key={t} onClick={() => setTab(t)}
                className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${tab===t ? 'bg-amber-500 text-gray-950' : 'text-gray-500 hover:text-gray-300'}`}>
                {l}{t==='skipped'&&skipped.length>0?` (${skipped.length})`:''}
              </button>
            ))}
          </div>

          {/* Player queue */}
          {tab === 'queue' && (
            <div className="card p-3 flex-1 overflow-hidden">
              <div className="space-y-1 max-h-[calc(100vh-220px)] overflow-y-auto pr-1">
                {state.players
                  .filter(p => !state.currentCategory || p.category === state.currentCategory)
                  .map((p, i) => {
                    const soldTeam = p.soldTo ? state.teams.find(t=>t.id===p.soldTo) : null
                    return (
                      <div key={p.id} className={`flex items-center justify-between px-2 py-2 rounded-lg text-xs ${i===state.currentPlayerIndex?'bg-amber-500/10 border border-amber-500/30':'hover:bg-gray-800'}`}>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-gray-600 w-5 shrink-0">{i+1}.</span>
                          <span className={`truncate ${p.status==='sold'?'text-gray-500 line-through':p.status==='skipped'?'text-gray-600':''}`}>{p.name}</span>
                          <span className={`badge shrink-0 ${cat(p.category)}`}>{p.category}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 ml-1">
                          <span className="text-gray-500">{fmt(p.basePrice)}</span>
                          {p.status==='sold' && (
                            <div className="flex items-center gap-1">
                              <span className="badge bg-green-500/20 text-green-400">{fmt(p.soldPrice!)}</span>
                              <span className="text-gray-500 text-xs" title={soldTeam?.name}>→{soldTeam?.name?.split(' ').map(w=>w[0]).join('')}</span>
                              <button className="text-gray-600 hover:text-amber-400 ml-1" title="Edit sale"
                                onClick={() => setEditModal({open:true,playerId:p.id,teamId:p.soldTo!,price:String(p.soldPrice)})}>✏️</button>
                            </div>
                          )}
                          {p.status==='skipped' && <span className="badge bg-gray-700 text-gray-500">Skip</span>}
                          {i===state.currentPlayerIndex && <span className="badge bg-amber-500/20 text-amber-400">Now</span>}
                        </div>
                      </div>
                    )
                  })}
              </div>
            </div>
          )}

          {/* Teams */}
          {tab === 'teams' && (
            <div className="flex flex-col gap-3 max-h-[calc(100vh-220px)] overflow-y-auto">
              {state.teams.map(team => {
                const remaining = team.purse - team.spent
                const pct = Math.round((team.spent/team.purse)*100)
                const teamPlayers = state.players.filter(p=>p.soldTo===team.id)
                return (
                  <div key={team.id} className="card p-4">
                    <div className="flex justify-between items-start mb-1">
                      <div><p className="font-bold text-sm">{team.name}</p><p className="text-xs text-gray-500">{team.ownerName}</p></div>
                      <div className="text-right">
                        <p className="text-amber-400 font-bold text-sm">{fmt(remaining)}</p>
                        <p className="text-xs text-gray-600">{teamPlayers.length}/{team.maxPlayers} players · min {team.minPlayers}</p>
                      </div>
                    </div>
                    <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden mb-2">
                      <div className="h-full bg-amber-500 rounded-full" style={{width:`${pct}%`}}/>
                    </div>
                    {/* Category composition */}
                    {state.categories.length > 0 && (
                      <div className="grid grid-cols-2 gap-1 mb-2">
                        {state.categories.map(cat => {
                          const count = teamPlayers.filter(p => p.category === cat).length
                          return count > 0 ? (
                            <span key={cat} className="text-[10px] bg-gray-800/60 text-gray-400 px-1.5 py-0.5 rounded">
                              {cat}: {count}
                            </span>
                          ) : null
                        })}
                      </div>
                    )}
                    {teamPlayers.map(p => (
                      <div key={p.id} className="flex justify-between text-xs py-0.5">
                        <span className="text-gray-400 truncate mr-2">{p.name}</span>
                        <span className="text-amber-400 shrink-0">{fmt(p.soldPrice!)}</span>
                      </div>
                    ))}
                    {/* Purse warning */}
                    {remaining < team.purse * 0.15 && <p className="text-red-400 text-[10px] mt-1">⚠️ Very low purse!</p>}
                  </div>
                )
              })}
            </div>
          )}

          {/* Skipped */}
          {tab === 'skipped' && (
            <div className="card p-3">
              {skipped.length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-4">No skipped players</p>
              ) : (
                <div className="space-y-1">
                  {skipped.map(p => (
                    <div key={p.id} className="flex justify-between text-xs px-2 py-2 hover:bg-gray-800 rounded-lg">
                      <span className="text-gray-400">{p.name}</span>
                      <span className={`badge ${cat(p.category)}`}>{p.category}</span>
                    </div>
                  ))}
                  <button className="btn-ghost w-full mt-3 text-xs" onClick={() => act('START_SECOND_ROUND')}>
                    🔄 Re-auction all skipped
                  </button>
                </div>
              )}
            </div>
          )}
        {/* MSG TAB */}
          {tab === 'msg' && (
            <div className="flex flex-col gap-3">
              <div className="card p-4">
                <div className="flex justify-between items-center mb-2">
                  <p className="label text-xs">Send Announcement</p>
                  <button className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1 font-semibold"
                    onClick={() => sendJoinLink(msgTeam)}>
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                    {msgTeam ? 'Send their link' : 'Send all links'}
                  </button>
                </div>
                <select className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2 text-sm mb-2 focus:outline-none focus:border-amber-500"
                  value={msgTeam ?? ''} onChange={e => setMsgTeam(e.target.value || null)}>
                  <option value="">📢 Broadcast to all teams</option>
                  {state.teams.map(t => <option key={t.id} value={t.id}>→ {t.name} only</option>)}
                </select>
                <textarea className="w-full bg-gray-800 border border-gray-700 rounded-xl px-3 py-2 text-sm mb-2 focus:outline-none focus:border-amber-500 resize-none"
                  rows={2} placeholder="Type your message..."
                  value={msgText} onChange={e => setMsgText(e.target.value)} />
                <button className="btn-amber w-full text-sm py-2" disabled={!msgText.trim() || msgSending}
                  onClick={async () => {
                    setMsgSending(true)
                    await act('SEND_MESSAGE', { text: msgText.trim(), toTeamId: msgTeam })
                    setMsgText(''); setMsgSending(false)
                  }}>
                  {msgSending ? 'Sending...' : '📢 Send'}
                </button>
              </div>
              <div className="card p-3 flex-1">
                <p className="label mb-2 text-xs">Message History</p>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {[...(state.messages ?? [])].reverse().map(m => {
                    const toTeam = m.toTeamId ? state.teams.find(t => t.id === m.toTeamId) : null
                    return (
                      <div key={m.id} className="bg-gray-800 rounded-lg px-3 py-2 text-xs">
                        <div className="flex justify-between mb-0.5">
                          <span className="text-amber-400 font-bold">{toTeam ? `→ ${toTeam.name}` : '📢 All'}</span>
                          <span className="text-gray-600">{new Date(m.ts).toLocaleTimeString()}</span>
                        </div>
                        <p className="text-gray-300">{m.text}</p>
                      </div>
                    )
                  })}
                  {(state.messages ?? []).length === 0 && <p className="text-gray-600 text-xs text-center py-2">No messages sent yet</p>}
                </div>
              </div>
            </div>
          )}

          {/* INFO TAB */}
          {tab === 'info' && (
            <div className="flex flex-col gap-3">
              {/* Room codes */}
              <div className="card p-4">
                <div className="flex justify-between items-center mb-3">
                  <p className="label text-xs">Room Info</p>
                  <button className="text-xs font-semibold text-gray-500 hover:text-amber-400"
                    onClick={() => copyText(`${origin}/screen?room=${roomCode}`, 'screen')}>
                    {copiedKey==='screen' ? '✅ Copied' : '🔗 Copy screen link'}
                  </button>
                </div>
                <div className="mb-2">
                  <p className="text-xs text-gray-600 mb-0.5">Room Code</p>
                  <p className="font-mono font-black text-xl text-amber-400 tracking-widest">{roomCode}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-600 mb-0.5">Auctioneer Code (private)</p>
                  <p className="font-mono font-bold text-lg text-amber-300">{state.auctioneerCode}</p>
                </div>
              </div>

              {/* Team codes with regen + send */}
              <div className="card p-4">
                <div className="flex justify-between items-center mb-3">
                  <p className="label text-xs">Team Join Links</p>
                  <button className="text-xs font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1"
                    onClick={() => sendJoinLink(null)}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                    Send all links
                  </button>
                </div>
                {state.teams.map(t => {
                  const link = `${origin}/bid?room=${roomCode}&tcode=${t.joinCode}`
                  const ck = 'copy-'+t.id
                  return (
                    <div key={t.id} className="border-b border-gray-800 last:border-0 py-2">
                      <div className="flex justify-between items-center mb-1">
                        <span className="font-semibold text-sm">{t.name}</span>
                        <a href={link} target="_blank"
                          className="font-mono font-bold text-amber-400 hover:text-amber-300 underline underline-offset-2 text-sm">
                          {t.joinCode} ↗
                        </a>
                      </div>
                      <div className="flex gap-1.5 flex-wrap">
                        <button className="text-xs px-2 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 transition-all"
                          onClick={() => copyText(link, ck)}>
                          {copiedKey===ck ? '✅ Copied' : '🔗 Copy link'}
                        </button>
                        <button className="text-xs px-2 py-1 rounded-lg bg-gray-800 hover:bg-amber-500/20 text-amber-400 transition-all flex items-center gap-1"
                          onClick={() => sendJoinLink(t.id)}>
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                          Send to owner
                        </button>
                        <button
                          className={`text-xs px-2 py-1 rounded-lg transition-all ${regenTeamId===t.id ? 'bg-gray-800 text-gray-500 cursor-wait' : 'bg-red-900/30 hover:bg-red-900/50 text-red-400'}`}
                          disabled={regenTeamId===t.id}
                          onClick={() => regenCode(t.id)}>
                          {regenTeamId===t.id ? '⏳ Generating...' : '🔄 New code'}
                        </button>
                      </div>
                    </div>
                  )
                })}
                <p className="text-gray-600 text-xs mt-3">🔄 &quot;New code&quot; expires the old link instantly. Share the new one with the owner.</p>
              </div>

              {/* Auto-advance setting */}
              <div className="card p-4">
                <p className="label text-xs mb-2">Auto-advance After Sale</p>
                <div className="flex gap-1.5 flex-wrap">
                  {[[0,'Off'],[5,'5s'],[10,'10s'],[15,'15s']].map(([v,l]) => (
                    <button key={v} onClick={() => act('SET_AUTO_ADVANCE', {secs: v})}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${state.config.autoAdvanceSecs===v ? 'bg-amber-500 text-black' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>{l}</button>
                  ))}
                </div>
                {state.config.autoAdvanceSecs > 0 && <p className="text-gray-600 text-[10px] mt-1">Next player draws automatically {state.config.autoAdvanceSecs}s after each sale</p>}
              </div>

              {/* Big screen */}
              <div className="card p-4">
                <p className="label text-xs mb-2">Big Screen / Projector</p>
                <div className="flex gap-2">
                  <a href={`/screen?room=${roomCode}`} target="_blank" className="btn-ghost text-xs flex-1 text-center">📺 Open Big Screen</a>
                  <a href={`/watch?room=${roomCode}`} target="_blank" className="btn-ghost text-xs text-center">👀 Guest View</a>
                  <button className="btn-ghost text-xs" onClick={() => copyText(`${origin}/screen?room=${roomCode}`, 'screen2')}>
                    {copiedKey==='screen2' ? '✅' : '🔗 Copy'}
                  </button>
                </div>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}

export default function AuctioneerPage() { return <Suspense><AuctioneerInner /></Suspense> }
