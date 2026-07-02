import { NextResponse } from 'next/server'
import { getRoom } from '@/lib/store'

export async function POST(req: Request) {
  const { roomCode, joinCode } = await req.json() as { roomCode: string; joinCode: string }
  const state = getRoom(roomCode)
  if (!state) return NextResponse.json({ error: 'Room not found' }, { status: 404 })

  // Check auctioneer code
  if (joinCode.toUpperCase() === state.auctioneerCode) {
    return NextResponse.json({ role: 'auctioneer', auctioneerCode: state.auctioneerCode })
  }

  // Check team codes
  const team = state.teams.find(t => t.joinCode === joinCode.toUpperCase())
  if (team) return NextResponse.json({ role: 'bidder', teamId: team.id, teamName: team.name })

  return NextResponse.json({ error: 'Invalid code — check with your auctioneer' }, { status: 401 })
}
