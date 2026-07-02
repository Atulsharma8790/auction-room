import { NextResponse } from 'next/server'
import { getRoom, setRoom, currentPlayer, bidIncrement } from '@/lib/store'
import { broadcast } from '@/lib/broadcast'

export async function POST(req: Request) {
  const { roomCode, teamId, amount } = await req.json() as { roomCode: string; teamId: string; amount?: number }
  const state = getRoom(roomCode)
  if (!state) return NextResponse.json({ error: 'Room not found' }, { status: 404 })
  if (state.phase !== 'live' && state.phase !== 'second-round') return NextResponse.json({ error: 'Auction not live' }, { status: 400 })

  const player = currentPlayer(state)
  if (!player || player.status !== 'in-auction') return NextResponse.json({ error: 'No active player' }, { status: 400 })

  const team = state.teams.find(t => t.id === teamId)
  if (!team) return NextResponse.json({ error: 'Team not found' }, { status: 404 })

  const inc = amount ?? bidIncrement(state.currentBid)
  const newBid = Math.round((state.currentBid + inc) * 100) / 100

  const remaining = team.purse - team.spent
  if (newBid > remaining) return NextResponse.json({ error: `Insufficient purse — you have ${state.config.currency}${remaining}${state.config.priceUnit} left` }, { status: 400 })
  if (state.currentBidder === teamId) return NextResponse.json({ error: 'You already have the highest bid' }, { status: 400 })
  if (team.players.length >= team.maxPlayers) return NextResponse.json({ error: `Team full (max ${team.maxPlayers} players)` }, { status: 400 })

  state.currentBid = newBid
  state.currentBidder = teamId
  if (state.config.timerEnabled) { state.timerSeconds = state.config.timerDuration; state.timerActive = true }

  setRoom(state)
  broadcast(roomCode, state)
  return NextResponse.json({ ok: true, newBid })
}
