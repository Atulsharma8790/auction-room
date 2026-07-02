import { NextResponse } from 'next/server'
import { rooms, Team } from '@/lib/store'

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const tcode = (searchParams.get('tcode') ?? '').toUpperCase()
  if (!tcode) return NextResponse.json({ error: 'No code' }, { status: 400 })

  const roomCodes = Array.from(rooms.keys())
  for (const roomCode of roomCodes) {
    const state = rooms.get(roomCode)!
    const team = state.teams.find((t: Team) => t.joinCode === tcode)
    if (team) return NextResponse.json({ roomCode, teamId: team.id, type: 'team' })
    if (state.auctioneerCode === tcode) return NextResponse.json({ roomCode, type: 'auctioneer' })
  }
  return NextResponse.json({ error: 'Code not found in any active room' }, { status: 404 })
}
