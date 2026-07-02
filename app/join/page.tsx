'use client'
import { Suspense, useState, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'

function JoinInner() {
  const params = useSearchParams()
  const roomCode = (params.get('room') ?? '').toUpperCase()
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    // Check if we have a saved team code for this room
    const saved = sessionStorage.getItem(`team_code_${roomCode}`)
    if (saved) { window.location.href = `/bid?room=${roomCode}&tcode=${saved}`; }
  }, [roomCode])

  async function join() {
    const c = code.trim().toUpperCase()
    if (!c) return
    setLoading(true); setError('')
    const res = await fetch('/api/join', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode, joinCode: c }),
    })
    const data = await res.json()
    setLoading(false)
    if (data.error) { setError(data.error); return }
    if (data.role === 'auctioneer') {
      window.location.href = `/auctioneer?room=${roomCode}&acode=${c}`
    } else if (data.role === 'bidder') {
      sessionStorage.setItem(`team_code_${roomCode}`, c)
      window.location.href = `/bid?room=${roomCode}&tcode=${c}`
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="card p-8 w-full max-w-sm">
        <div className="text-center mb-6">
          <p className="text-4xl mb-3">🔑</p>
          <h1 className="text-xl font-black">Enter Your Code</h1>
          <p className="text-gray-500 text-sm mt-1">Room: <span className="text-amber-400 font-mono font-bold">{roomCode}</span></p>
        </div>
        <input
          className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-xl font-mono tracking-widest uppercase text-center focus:outline-none focus:border-amber-500 mb-3"
          placeholder="YOUR CODE"
          value={code}
          onChange={e => setCode(e.target.value.toUpperCase())}
          onKeyDown={e => e.key === 'Enter' && join()}
          maxLength={6}
          autoFocus
        />
        {error && <p className="text-red-400 text-sm text-center mb-3">⚠ {error}</p>}
        <button className="btn-amber w-full py-3" onClick={join} disabled={loading}>
          {loading ? 'Verifying...' : 'Enter Auction →'}
        </button>
        <p className="text-gray-600 text-xs text-center mt-3">Your auctioneer shared your team code with you. Each team has a unique code.</p>
        <a href="/" className="block text-center text-gray-600 hover:text-gray-400 text-xs mt-4">← Back to home</a>
      </div>
    </div>
  )
}

export default function JoinPage() { return <Suspense><JoinInner /></Suspense> }
