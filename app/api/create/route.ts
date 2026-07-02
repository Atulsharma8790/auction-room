import { NextResponse } from 'next/server'
import { rooms, makeCode, AuctionState, Player, Team, AuctionConfig } from '@/lib/store'

export async function POST(req: Request) {
  const body = await req.json() as {
    players: Array<{
      name: string; category: string; nationality?: string; basePrice: number
      photoUrl?: string; extraFields: Record<string, string>; isRetained?: boolean
    }>
    teams: Array<{ name: string; ownerName: string; purse: number; minPlayers: number; maxPlayers: number }>
    config: AuctionConfig
  }

  const roomCode       = makeCode(5)
  const auctioneerCode = makeCode(6)

  const catSet = new Set<string>()
  body.players.forEach(p => p.category && catSet.add(p.category))
  const categories = Array.from(catSet)

  const players: Player[] = body.players.map((p, i) => ({
    id: `p${i}`, name: p.name, category: p.category || 'Other',
    nationality: p.nationality, basePrice: p.basePrice,
    photoUrl: p.photoUrl || '', extraFields: p.extraFields || {},
    status: 'unsold', isRetained: p.isRetained,
  }))

  const teams: Team[] = body.teams.map((t, i) => ({
    id: `t${i}`, name: t.name, ownerName: t.ownerName,
    joinCode: makeCode(5), purse: t.purse, spent: 0,
    players: [], wishlist: [],
    minPlayers: t.minPlayers || 0, maxPlayers: t.maxPlayers || 99,
  }))

  const config: AuctionConfig = { ...body.config, autoAdvanceSecs: body.config.autoAdvanceSecs ?? 0 }
  const state: AuctionState = {
    roomCode, auctioneerCode, phase: 'setup', config,
    players, teams, currentPlayerIndex: -1, currentCategory: null,
    currentBid: 0, currentBidder: null,
    timerSeconds: body.config.timerDuration, timerActive: false,
    pauseMessage: '', categories, messages: [], bidLog: [], lastUndo: null, createdAt: Date.now(),
  }

  rooms.set(roomCode, state)
  return NextResponse.json({
    roomCode, auctioneerCode,
    teams: teams.map(t => ({ id: t.id, name: t.name, joinCode: t.joinCode })),
  })
}
