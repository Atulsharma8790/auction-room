'use client'
import { useState, useRef } from 'react'
import { ThemeToggle } from '@/components/ThemeToggle'
import { MandalaBackground } from '@/components/MandalaBackground'
import Papa from 'papaparse'
import { Player, AuctionConfig } from '@/lib/store'

const AUCTIONEER_PIN = process.env.NEXT_PUBLIC_AUCTIONEER_PIN || 'AUCTION2024'

const CRICKET_TEMPLATE = `Name,Category,Nationality,Base Price,Photo URL,Batting Average,Strike Rate,Wickets,Economy,Best Score,Best Bowling
Virat Kohli,Batter,Indian,200,/players/virat-kohli.jpg,53.2,138.5,,,120*,
Jasprit Bumrah,Bowler,Indian,200,/players/jasprit-bumrah.jpg,,,180,6.8,,5/10
MS Dhoni,Wicket-Keeper,Indian,200,/players/ms-dhoni.jpg,26.0,135.9,,,84*,
Hardik Pandya,All-Rounder,Indian,150,/players/hardik-pandya.jpg,28.1,147.2,95,8.1,91,3/20
Pat Cummins,Bowler,Overseas,200,/players/pat-cummins.jpg,,,210,7.2,,6/33
David Warner,Batter,Overseas,150,/players/david-warner.jpg,41.6,142.3,,,100*,
Rashid Khan,Bowler,Overseas,150,/players/rashid-khan.jpg,,,400,6.5,,7/18
Suryakumar Yadav,Batter,Indian,150,/players/suryakumar-yadav.jpg,46.5,189.2,,,117,
KL Rahul,Wicket-Keeper,Indian,100,/players/kl-rahul.jpg,47.1,136.8,,,110*,
Glenn Maxwell,All-Rounder,Overseas,100,/players/glenn-maxwell.jpg,33.0,154.8,40,7.9,,4/26
`

type TeamRow = { name: string; owners: string; purse: string }
type RoomResult = { roomCode: string; auctioneerCode: string; teams: { id: string; name: string; joinCode: string }[] }
type Role = 'owner' | 'guest' | 'auctioneer'

export default function SetupPage() {
  const [role, setRole] = useState<Role>('owner')

  // ── Owner join
  const [joinCode, setJoinCode]       = useState('')
  const [joinErr, setJoinErr]         = useState('')

  // ── Guest watch
  const [watchCode, setWatchCode]     = useState('')
  const [watchErr, setWatchErr]       = useState('')

  // ── Auctioneer PIN
  const [pinInput, setPinInput]       = useState('')
  const [showPin, setShowPin]         = useState(false)
  const [pinError, setPinError]       = useState('')
  const [unlocked, setUnlocked]       = useState(false)

  // ── Create auction state
  const [players, setPlayers]         = useState<Omit<Player, 'id' | 'status'>[]>([])
  const [csvHeaders, setCsvHeaders]   = useState<string[]>([])
  const [teams, setTeams]             = useState<TeamRow[]>([
    { name: 'Mumbai Indians', owners: 'Owner 1', purse: '1000' },
    { name: 'Chennai Super Kings', owners: 'Owner 2', purse: '1000' },
  ])
  const [minPlayers, setMinPlayers]   = useState('11')
  const [maxPlayers, setMaxPlayers]   = useState('25')
  const [config, setConfig]           = useState<AuctionConfig>({
    timerEnabled: true, timerDuration: 30, bidMode: 'both',
    currency: '₹', priceUnit: 'L', autoAdvanceSecs: 0,
  })
  const [creating, setCreating]       = useState(false)
  const [createError, setCreateError] = useState('')
  const [result, setResult]           = useState<RoomResult | null>(null)
  const [resultTeams, setResultTeams] = useState<RoomResult['teams']>([])
  const [quickMsg, setQuickMsg]       = useState('')
  const [copied, setCopied]           = useState<string | null>(null)
  const [regenId, setRegenId]         = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // ── helpers
  function copyText(text: string, key: string) {
    navigator.clipboard.writeText(text).then(() => { setCopied(key); setTimeout(() => setCopied(null), 2000) })
  }
  function setConf<K extends keyof AuctionConfig>(key: K, val: AuctionConfig[K]) { setConfig(c => ({ ...c, [key]: val })) }
  function addTeam() { setTeams(t => [...t, { name: `Team ${t.length+1}`, owners: '', purse: '1000' }]) }
  function removeTeam(i: number) { setTeams(t => t.filter((_, j) => j !== i)) }
  function updateTeam(i: number, key: keyof TeamRow, val: string) { setTeams(t => t.map((row, j) => j === i ? { ...row, [key]: val } : row)) }

  function downloadTemplate() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([CRICKET_TEMPLATE], { type: 'text/csv' }))
    a.download = 'auction-players-template.csv'; a.click()
  }

  function onCSV(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return
    Papa.parse(file, {
      header: true, skipEmptyLines: true,
      complete(results) {
        const rows = results.data as Record<string, string>[]
        const headers = results.meta.fields ?? []
        setCsvHeaders(headers)
        const parsed: Omit<Player, 'id' | 'status'>[] = rows.map(r => {
          const name = r[headers[0]] ?? ''
          const category = r[headers[1]] ?? 'Other'
          const nationality = headers[2] ? (r[headers[2]] ?? '') : ''
          const basePrice = parseFloat(r[headers[3]] ?? '10') || 10
          const photoUrl = headers[4] ? (r[headers[4]] ?? '') : ''
          const extraFields: Record<string, string> = {}
          headers.slice(5).forEach(h => { if (r[h]) extraFields[h] = r[h] })
          return { name, category, nationality, basePrice, photoUrl, extraFields, isRetained: false }
        }).filter(p => p.name)
        setPlayers(parsed)
      },
    })
  }

  async function create() {
    if (!players.length) { setCreateError('Upload a player CSV first.'); return }
    if (teams.length < 2) { setCreateError('Need at least 2 teams.'); return }
    if (teams.some(t => !t.name.trim())) { setCreateError('All teams need a name.'); return }
    setCreating(true); setCreateError('')
    try {
      const res = await fetch('/api/create', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          players, config,
          teams: teams.map(t => ({
            name: t.name.trim(),
            ownerName: t.owners.trim(),
            purse: parseFloat(t.purse) || 1000,
            minPlayers: parseInt(minPlayers) || 11,
            maxPlayers: parseInt(maxPlayers) || 25,
          })),
        }),
      })
      const data = await res.json()
      if (data.roomCode) { setResult(data); setResultTeams(data.teams) }
      else setCreateError(data.error || 'Failed to create')
    } catch { setCreateError('Network error') } finally { setCreating(false) }
  }

  async function regenCode(teamId: string) {
    if (!result) return; setRegenId(teamId)
    const res = await fetch('/api/action', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: result.roomCode, type: 'REGEN_JOIN_CODE', teamId }),
    })
    const data = await res.json()
    if (data.newCode) setResultTeams(prev => prev.map(t => t.id === teamId ? { ...t, joinCode: data.newCode } : t))
    setRegenId(null)
  }

  async function sendMsgToOwner(teamId: string | null) {
    if (!result) return
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    let text = ''
    if (teamId) {
      const t = resultTeams.find(t => t.id === teamId); if (!t) return
      text = `${quickMsg ? quickMsg + '  ' : ''}Your join link: ${origin}/bid?room=${result.roomCode}&tcode=${t.joinCode}`
    } else {
      const links = resultTeams.map(t => `${t.name}: ${origin}/bid?room=${result.roomCode}&tcode=${t.joinCode}`).join('  |  ')
      text = `${quickMsg ? quickMsg + '  ' : ''}${links}`
    }
    await fetch('/api/action', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: result.roomCode, type: 'SEND_MESSAGE', text, toTeamId: teamId }),
    })
  }

  // ── Owner join handler
  function handleOwnerJoin() {
    const code = joinCode.trim().toUpperCase()
    if (!code) { setJoinErr('Enter your code'); return }
    if (code.length === 6) {
      // Look up the room code for this auctioneer code
      fetch(`/api/lookup?tcode=${code}`)
        .then(r => r.json())
        .then(data => {
          if (data.roomCode) window.location.href = `/auctioneer?room=${data.roomCode}&acode=${code}`
          else setJoinErr('Auctioneer code not found. Is the auction active?')
        })
        .catch(() => setJoinErr('Network error. Is the server running?'))
      return
    }
    if (code.length === 5) { window.location.href = `/bid?room=AUTO&tcode=${code}`; return }
    setJoinErr('5-char = team owner · 6-char = auctioneer panel')
  }

  // ── Guest watch handler
  function handleWatch() {
    const code = watchCode.trim().toUpperCase()
    if (!code || code.length < 4) { setWatchErr('Enter the room code (shown on big screen)'); return }
    window.location.href = `/watch?room=${code}`
  }

  // ── PIN check
  function checkPin() {
    if (pinInput.trim().toUpperCase() === AUCTIONEER_PIN.toUpperCase()) { setUnlocked(true); setPinError('') }
    else setPinError('Incorrect passcode')
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  // ────────────── RESULT VIEW ──────────────
  if (result) {
    const bidBase     = `${origin}/bid?room=${result.roomCode}&tcode=`
    const aucLink     = `${origin}/auctioneer?room=${result.roomCode}&acode=${result.auctioneerCode}`
    const screenLink  = `${origin}/screen?room=${result.roomCode}`
    return (
      <div className="relative min-h-screen">
        <MandalaBackground />
        <main className="relative z-10 max-w-2xl mx-auto px-4 py-12">
          <div className="flex justify-between items-center mb-8">
            <div className="text-center flex-1">
              <div className="text-5xl mb-3">🎉</div>
              <h1 className="text-3xl font-black">Auction Room Created!</h1>
            </div>
            <ThemeToggle />
          </div>

          <div className="card p-6 mb-5 border-amber-500/30">
            <p className="label mb-2">Your Auctioneer Code (keep private)</p>
            <div className="text-4xl font-mono font-black text-amber-400 tracking-[0.2em] mb-3">{result.auctioneerCode}</div>
            <div className="flex gap-2 flex-wrap items-center">
              <a href={aucLink} target="_blank" className="btn-amber inline-flex items-center">🏏 Open Auctioneer Panel →</a>
              <button className="btn-ghost inline-flex items-center" onClick={() => copyText(aucLink, 'auclink')}>{copied==='auclink'?'✅ Copied!':'🔗 Copy Link'}</button>
              <a href={screenLink} target="_blank" className="btn-ghost inline-flex items-center">📺 Big Screen</a>
            </div>
          </div>

          <div className="card p-5 mb-5">
            <p className="label mb-3">Team Join Links</p>
            <div className="space-y-2">
              {resultTeams.map(t => {
                const link = `${bidBase}${t.joinCode}`
                return (
                  <div key={t.id} className="bg-gray-800 rounded-xl px-4 py-3">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold">{t.name}</span>
                      <a href={link} target="_blank" className="font-mono text-xl font-black text-amber-400 hover:text-amber-300 underline tracking-widest">{t.joinCode}</a>
                    </div>
                    <p className="text-gray-500 text-xs truncate mb-2">{link}</p>
                    <div className="flex gap-2 flex-wrap">
                      <button className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-gray-700 hover:bg-gray-600 text-gray-200 transition-all" onClick={() => copyText(link, t.joinCode)}>{copied===t.joinCode?'✅ Copied!':'🔗 Copy link'}</button>
                      <button className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 hover:bg-amber-500/20 transition-all" onClick={() => sendMsgToOwner(t.id)}>📤 Send to owner</button>
                      <button disabled={regenId===t.id} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-900/20 border border-red-500/20 text-red-400 hover:bg-red-900/40 transition-all disabled:opacity-50" onClick={() => regenCode(t.id)}>{regenId===t.id?'⏳ Regen…':'🔄 New code'}</button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="card p-5 mb-5">
            <p className="label mb-3">📢 Message Owners</p>
            <textarea className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-sm mb-3 focus:outline-none focus:border-amber-500 resize-none" rows={2} placeholder="Custom message prefix…" value={quickMsg} onChange={e => setQuickMsg(e.target.value)} />
            <div className="flex gap-2 flex-wrap">
              {resultTeams.map(t => {
                const fullMsg = `${quickMsg}${quickMsg ? '\n\n' : ''}${t.name} join link: ${bidBase}${t.joinCode}`
                return <button key={t.id} className="btn-ghost text-xs" onClick={() => copyText(fullMsg, 'msg-'+t.joinCode)}>{copied==='msg-'+t.joinCode?'✅ Copied!':`📋 Copy for ${t.name}`}</button>
              })}
              <button className="btn-ghost text-xs" onClick={() => { const all = resultTeams.map(t => `${t.name}: ${bidBase}${t.joinCode}`).join('\n'); copyText(`${quickMsg}${quickMsg?'\n\n':''}${all}`, 'msgall') }}>{copied==='msgall'?'✅ Copied!':'📋 Copy All Links'}</button>
              <button className="btn-ghost text-xs" onClick={() => sendMsgToOwner(null)}>📤 Send All via Message</button>
            </div>
          </div>

          <button className="btn-ghost w-full mb-2" onClick={() => setResult(null)}>← Create Another Auction</button>
          <footer className="text-center py-6"><p className="text-gray-600 text-xs"></p></footer>
        </main>
      </div>
    )
  }

  // ────────────── MAIN LANDING ──────────────
  return (
    <div className="relative min-h-screen">
      <MandalaBackground />
      <div className="absolute top-4 right-4 z-50"><ThemeToggle /></div>

      <main className="relative z-10 max-w-3xl mx-auto px-4 py-12">
        {/* Header */}
        <div className="text-center mb-10">
          <div className="text-6xl mb-4">🏏</div>
          <h1 className="text-4xl font-black text-amber-400">AuctionRoom</h1>
          <p className="text-gray-400 text-lg mt-1">Real-time IPL-style live auction platform</p>
        </div>

        {/* Role tabs */}
        <div className="flex rounded-2xl bg-gray-900/70 backdrop-blur p-1.5 mb-8 gap-1 border border-gray-800">
          {([
            { id: 'owner' as Role, icon: '🧑‍💼', label: 'Team Owner' },
            { id: 'guest' as Role, icon: '👀', label: 'Guest / Watch' },
            { id: 'auctioneer' as Role, icon: '🎙', label: 'Auctioneer' },
          ]).map(tab => (
            <button key={tab.id} onClick={() => setRole(tab.id)}
              className={`flex-1 py-3 rounded-xl font-bold text-sm transition-all ${role===tab.id ? 'bg-amber-500 text-black shadow-lg shadow-amber-500/20' : 'text-gray-400 hover:text-white'}`}>
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>

        {/* ── OWNER ──────────────────────────── */}
        {role === 'owner' && (
          <div className="card p-8 max-w-lg mx-auto text-center">
            <div className="text-5xl mb-4">🧑‍💼</div>
            <h3 className="text-xl font-bold mb-1">Join Your Auction</h3>
            <p className="text-gray-400 text-sm mb-6">Enter the team code your auctioneer shared with you</p>
            <div className="flex gap-2">
              <input value={joinCode} onChange={e => { setJoinCode(e.target.value.toUpperCase()); setJoinErr('') }}
                onKeyDown={e => e.key==='Enter' && handleOwnerJoin()}
                className="input flex-1 text-center text-2xl tracking-[0.3em] font-mono py-4"
                placeholder="XYZAB" maxLength={6} />
              <button className="btn-amber px-7 py-4 text-base font-black" onClick={handleOwnerJoin}>Join →</button>
            </div>
            {joinErr && <p className="text-red-400 text-sm mt-2">{joinErr}</p>}
            <p className="text-gray-600 text-xs mt-3">5-char code = team view · 6-char code = auctioneer panel</p>
          </div>
        )}

        {/* ── GUEST ──────────────────────────── */}
        {role === 'guest' && (
          <div className="card p-8 max-w-lg mx-auto">
            <div className="text-center mb-6">
              <div className="text-5xl mb-3">👀</div>
              <h3 className="text-xl font-bold">Watch Live Auction</h3>
              <p className="text-gray-400 text-sm mt-1">View bids, standings and stats — no login needed</p>
            </div>
            <div className="flex gap-2 mb-4">
              <input value={watchCode} onChange={e => { setWatchCode(e.target.value.toUpperCase()); setWatchErr('') }}
                onKeyDown={e => e.key==='Enter' && handleWatch()}
                className="input flex-1 text-center text-2xl tracking-[0.3em] font-mono py-4"
                placeholder="ROOM CODE" maxLength={5} />
              <button className="btn-amber px-7 py-4 text-base font-black" onClick={handleWatch}>Watch →</button>
            </div>
            {watchErr && <p className="text-red-400 text-sm">{watchErr}</p>}
            <div className="grid grid-cols-3 gap-3 mt-5 text-center text-xs text-gray-500">
              <div className="bg-gray-800/50 rounded-xl p-3">📊<br/><span className="text-gray-400 mt-1 block">Live bids</span></div>
              <div className="bg-gray-800/50 rounded-xl p-3">🏆<br/><span className="text-gray-400 mt-1 block">Team standings</span></div>
              <div className="bg-gray-800/50 rounded-xl p-3">🛒<br/><span className="text-gray-400 mt-1 block">Sold history</span></div>
            </div>
            <p className="text-gray-700 text-xs text-center mt-3">Ask the auctioneer for the room code displayed on the big screen</p>
          </div>
        )}

        {/* ── AUCTIONEER ──────────────────────── */}
        {role === 'auctioneer' && !unlocked && (
          <div className="card p-8 max-w-md mx-auto text-center">
            <div className="text-5xl mb-4">🔐</div>
            <h3 className="text-xl font-bold text-amber-400 mb-1">Auctioneer Access</h3>
            <p className="text-gray-400 text-sm mb-6">This panel is protected. Enter your auctioneer passcode to continue.</p>
            <div className="flex gap-2">
              <input type={showPin ? 'text' : 'password'} value={pinInput}
                onChange={e => setPinInput(e.target.value)} onKeyDown={e => e.key==='Enter' && checkPin()}
                className="input flex-1 text-center text-xl tracking-widest py-4"
                placeholder="••••••••" />
              <button className="btn-ghost px-3" onClick={() => setShowPin(s => !s)}>{showPin ? '🙈' : '👁'}</button>
              <button className="btn-amber px-6 py-4 font-black" onClick={checkPin}>Unlock</button>
            </div>
            {pinError && <p className="text-red-400 text-sm mt-2">{pinError}</p>}
            <p className="text-gray-700 text-xs mt-4">Set <code className="text-gray-600">NEXT_PUBLIC_AUCTIONEER_PIN</code> in .env.local to change passcode</p>
          </div>
        )}

        {role === 'auctioneer' && unlocked && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-black text-amber-400">🏏 Create Auction Room</h2>
              <button className="btn-ghost text-xs py-1 px-3" onClick={() => setUnlocked(false)}>🔒 Lock</button>
            </div>

            {/* Players */}
            <section className="card p-6">
              <div className="flex items-center justify-between mb-4">
                <div><p className="label mb-1">Step 1 — Players</p><p className="text-sm text-gray-400">Upload CSV · mandatory columns shown below</p></div>
                <button className="btn-ghost text-xs" onClick={downloadTemplate}>⬇ Cricket Template</button>
              </div>
              <div className="grid grid-cols-2 gap-1 mb-3 text-xs">
                {[['Col 1: Name','required','amber'],['Col 2: Category','required','amber'],['Col 3: Nationality','optional','gray'],['Col 4: Base Price','required','amber'],['Col 5: Photo URL','optional','gray'],['Col 6+: Any stats','optional','gray']].map(([label,req,color],i) => (
                  <div key={i} className={`px-2 py-1.5 rounded-lg text-center ${color==='amber'?'bg-amber-500/10 text-amber-400 border border-amber-500/20':'bg-gray-800 text-gray-500'}`}>{label} <span className="opacity-60">({req})</span></div>
                ))}
              </div>
              <div className="border-2 border-dashed border-gray-700 hover:border-amber-500/50 rounded-xl p-8 text-center cursor-pointer transition-colors" onClick={() => fileRef.current?.click()}>
                {players.length > 0 ? (
                  <div>
                    <p className="text-2xl font-black text-amber-400">{players.length}</p>
                    <p className="text-gray-400 text-sm mt-1">players loaded</p>
                    {csvHeaders.length > 5 && <p className="text-xs text-gray-600 mt-1">Extra stats: {csvHeaders.slice(5).join(', ')}</p>}
                  </div>
                ) : (
                  <div><p className="text-3xl mb-2">📋</p><p className="text-gray-400 text-sm">Click to upload player CSV</p></div>
                )}
                <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={onCSV} />
              </div>
            </section>

            {/* Teams */}
            <section className="card p-6">
              <div className="flex items-center justify-between mb-4">
                <div><p className="label mb-1">Step 2 — Teams</p><p className="text-sm text-gray-400">Name · owner · purse · squad limits</p></div>
                <button className="btn-ghost text-xs" onClick={addTeam}>+ Add Team</button>
              </div>
              {/* Global squad limits */}
              <div className="flex items-center gap-3 mb-4 bg-gray-800/50 rounded-xl px-4 py-3">
                <span className="text-xs text-gray-500 font-semibold flex-1">Squad size (same for all teams)</span>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-gray-500">Min</label>
                  <input type="number" value={minPlayers} onChange={e => setMinPlayers(e.target.value)}
                    className="input py-1.5 w-16 text-center text-sm" min={1} max={99} />
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs text-gray-500">Max</label>
                  <input type="number" value={maxPlayers} onChange={e => setMaxPlayers(e.target.value)}
                    className="input py-1.5 w-16 text-center text-sm" min={1} max={99} />
                </div>
              </div>

              {/* Team rows — name · owners · purse */}
              <div className="grid grid-cols-[1fr_1fr_90px_24px] gap-2 text-xs text-gray-600 font-semibold mb-1 px-1">
                <span>Team Name</span><span>Owner(s) — comma separated</span><span>Purse</span><span/>
              </div>
              <div className="space-y-2">
                {teams.map((team, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_90px_24px] gap-2 items-center">
                    <input className="input py-2 text-sm" placeholder="Team name" value={team.name} onChange={e => updateTeam(i,'name',e.target.value)} />
                    <input className="input py-2 text-sm" placeholder="Owner 1, Owner 2…" value={team.owners} onChange={e => updateTeam(i,'owners',e.target.value)} />
                    <input className="input py-2 text-sm text-right" type="number" placeholder="Purse" value={team.purse} onChange={e => updateTeam(i,'purse',e.target.value)} />
                    <button className="text-gray-600 hover:text-red-400 text-xl font-bold leading-none" onClick={() => removeTeam(i)}>×</button>
                  </div>
                ))}
              </div>
            </section>

            {/* Config */}
            <section className="card p-6">
              <p className="label mb-4">Step 3 — Auction Settings</p>
              <div className="grid grid-cols-2 gap-5">
                <div>
                  <p className="text-sm font-semibold text-gray-300 mb-2">Countdown Timer</p>
                  <div className="flex gap-2 flex-wrap">
                    <button onClick={() => setConf('timerEnabled', false)} className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-all ${!config.timerEnabled?'bg-amber-500 text-gray-950':'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>Off</button>
                    {[15,30,45,60].map(s => (
                      <button key={s} onClick={() => { setConf('timerEnabled', true); setConf('timerDuration', s) }} className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-all ${config.timerEnabled&&config.timerDuration===s?'bg-amber-500 text-gray-950':'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>{s}s</button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-300 mb-2">Who Places Bids?</p>
                  <div className="flex gap-2 flex-wrap">
                    {[['owners','Owners'],['auctioneer','Auctioneer'],['both','Both']].map(([val, label]) => (
                      <button key={val} onClick={() => setConf('bidMode', val as AuctionConfig['bidMode'])} className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-all ${config.bidMode===val?'bg-amber-500 text-gray-950':'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>{label}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-300 mb-2">Currency</p>
                  <div className="flex gap-2">
                    {['₹','$','£','€'].map(c => (
                      <button key={c} onClick={() => setConf('currency', c)} className={`w-10 py-1.5 rounded-lg text-sm font-bold transition-all ${config.currency===c?'bg-amber-500 text-gray-950':'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>{c}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-300 mb-2">Price Unit</p>
                  <div className="flex gap-2">
                    {[['L','Lakhs'],['K','Thousands'],['','None']].map(([v,l]) => (
                      <button key={v} onClick={() => setConf('priceUnit', v)} className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-all ${config.priceUnit===v?'bg-amber-500 text-gray-950':'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>{l}</button>
                    ))}
                  </div>
                </div>
                <div className="col-span-2">
                  <p className="text-sm font-semibold text-gray-300 mb-2">Auto-advance after sale</p>
                  <div className="flex gap-2">
                    {[[0,'Off'],[5,'5s'],[10,'10s'],[15,'15s']].map(([v,l]) => (
                      <button key={v} onClick={() => setConf('autoAdvanceSecs', v as number)} className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-all ${config.autoAdvanceSecs===v?'bg-amber-500 text-gray-950':'bg-gray-800 text-gray-400 hover:bg-gray-700'}`}>{l}</button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {createError && <p className="text-red-400 text-sm">⚠ {createError}</p>}
            <button className="btn-amber w-full text-lg py-4" onClick={create} disabled={creating}>
              {creating ? 'Creating…' : '🔨 Create Auction Room →'}
            </button>
            <p className="text-center text-gray-600 text-xs">After creating, you get unique join codes per team — owners only access their own team.</p>
          </div>
        )}

        {/* Footer */}
        <footer className="text-center py-10 mt-4">
          <p className="text-gray-700 text-xs">Developed with ❤️ by <span className="text-amber-500 font-semibold">Atul Sharma</span> · AuctionRoom v2</p>
        </footer>
      </main>
    </div>
  )
}
