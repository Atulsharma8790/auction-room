'use client'
import { useEffect, useState, useCallback } from 'react'
import { AuctionState } from '@/lib/store'

export function useAuction(roomCode: string) {
  const [state, setState] = useState<AuctionState | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!roomCode) return
    let hasReceivedState = false

    // If no state received in 8s → room doesn't exist
    const timeout = setTimeout(() => {
      if (!hasReceivedState) {
        setError(`Room "${roomCode}" not found. Check the room code and try again.`)
      }
    }, 8000)

    const es = new EventSource(`/api/events?room=${roomCode}`)
    es.onmessage = e => {
      clearTimeout(timeout)
      hasReceivedState = true
      try { setState(JSON.parse(e.data)) } catch { /* ignore */ }
    }
    es.onerror = () => {
      // Only show "connection lost" if we previously had a live connection
      if (hasReceivedState) {
        setError('Connection lost — please refresh.')
      }
      // If we never got state, the 8s timeout will fire the "not found" message
    }
    return () => { es.close(); clearTimeout(timeout) }
  }, [roomCode])

  const action = useCallback(async (payload: Record<string, unknown>) => {
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode, ...payload }),
    })
    return res.json()
  }, [roomCode])

  const bid = useCallback(async (teamId: string) => {
    const res = await fetch('/api/bid', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode, teamId }),
    })
    return res.json()
  }, [roomCode])

  return { state, error, action, bid }
}
