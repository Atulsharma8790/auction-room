import { NextResponse } from 'next/server'
import { getRoom, setRoom, currentPlayer, nextUnsoldIndex, skippedPlayers, bidIncrement, makeCode, BidLogEntry } from '@/lib/store'
import { broadcast } from '@/lib/broadcast'

export async function POST(req: Request) {
  const body = await req.json() as Record<string, unknown>
  const { roomCode, type } = body as { roomCode: string; type: string }
  const state = getRoom(roomCode)
  if (!state) return NextResponse.json({ error: 'Room not found' }, { status: 404 })

  switch (type) {
    case 'START_AUCTION': {
      state.phase = 'live'
      state.currentPlayerIndex = -1
      break
    }
    case 'SET_CATEGORY': {
      state.currentCategory = (body.category as string) || null
      break
    }
    case 'NEXT_PLAYER': {
      const from = state.currentPlayerIndex + 1
      const next = nextUnsoldIndex(state, from)
      if (next === -1) {
        if (skippedPlayers(state).length === 0) state.phase = 'done'
      } else {
        // Reset block flags on teams
        state.teams.forEach(t => { t.blockedForCurrent = false })
        state.currentPlayerIndex = next
        state.currentBid = state.players[next].reservedBase ? 0 : state.players[next].basePrice
        state.currentBidder = null
        state.timerSeconds = state.config.timerDuration
        state.timerActive = false
        state.bidLog = []
        state.players[next].status = 'in-auction'
      }
      break
    }
    case 'START_BID': {
      if (state.config.timerEnabled) { state.timerActive = true; state.timerSeconds = state.config.timerDuration }
      break
    }
    case 'INCREMENT_BID': {
      const teamId = body.teamId as string | undefined
      const inc = bidIncrement(state.currentBid)
      const newBid = Math.round((state.currentBid + inc) * 100) / 100
      if (teamId) {
        const team = state.teams.find(t => t.id === teamId)
        if (team && newBid > team.purse - team.spent) {
          return NextResponse.json({ error: `${team.name} can't afford ${newBid}` }, { status: 400 })
        }
        if (team?.blockedForCurrent) {
          return NextResponse.json({ error: `${team.name} is blocked for this player` }, { status: 400 })
        }
      }
      state.currentBid = newBid
      if (teamId) {
        state.currentBidder = teamId
        const team = state.teams.find(t => t.id === teamId)
        if (team) state.bidLog.push({ teamId, teamName: team.name, amount: newBid, ts: Date.now() })
      }
      if (state.config.timerEnabled) { state.timerSeconds = state.config.timerDuration; state.timerActive = true }
      break
    }
    case 'TICK': {
      if (state.config.timerEnabled && state.timerActive && state.timerSeconds > 0) {
        state.timerSeconds -= 1
        if (state.timerSeconds === 0) {
          state.timerActive = false
          if (state.currentBidder) return doSell(state, roomCode)
          else return doSkip(state, roomCode)
        }
      }
      break
    }
    case 'PAUSE_TIMER':  state.timerActive = false; break
    case 'RESUME_TIMER': if (state.config.timerEnabled) state.timerActive = true; break
    case 'PAUSE_AUCTION': {
      state.phase = 'paused'
      state.timerActive = false
      state.pauseMessage = (body.message as string) || 'Auction paused'
      break
    }
    case 'RESUME_AUCTION': {
      state.phase = (state.players.some(p => p.status === 'skipped') &&
        state.currentPlayerIndex >= 0 &&
        nextUnsoldIndex(state, state.currentPlayerIndex + 1) === -1) ? 'second-round' : 'live'
      state.pauseMessage = ''
      break
    }
    case 'HAMMER': return doSell(state, roomCode)
    case 'MANUAL_SELL': {
      const { teamId, price } = body as { teamId: string; price: number }
      const team = state.teams.find(t => t.id === teamId)
      if (team && price > team.purse - team.spent) {
        return NextResponse.json({ error: `${team.name} only has ${state.config.currency}${team.purse - team.spent}${state.config.priceUnit}` }, { status: 400 })
      }
      const player = currentPlayer(state)
      if (player) {
        state.lastUndo = { type: 'MANUAL_SELL', playerId: player.id, teamId: player.soldTo ?? '', price: player.soldPrice ?? 0, playerPrevStatus: player.status, ts: Date.now() }
        player.status = 'sold'; player.soldTo = teamId; player.soldPrice = price
        if (team) { team.spent += price; team.players.push(player.id) }
      }
      state.timerActive = false; state.currentBidder = null
      break
    }
    case 'UNDO_HAMMER': {
      const undo = state.lastUndo
      if (!undo || Date.now() - undo.ts > 60000) {
        return NextResponse.json({ error: 'Nothing to undo or window expired' }, { status: 400 })
      }
      const p = state.players.find(pl => pl.id === undo.playerId)
      if (p) {
        const oldTeam = state.teams.find(t => t.id === p.soldTo)
        if (oldTeam) { oldTeam.spent -= (p.soldPrice ?? 0); oldTeam.players = oldTeam.players.filter(id => id !== p.id) }
        p.status = 'in-auction'; p.soldTo = undefined; p.soldPrice = undefined
      }
      state.currentBid = undo.price > 0 ? undo.price : (p?.basePrice ?? 0)
      state.currentBidder = undo.teamId || null
      state.currentPlayerIndex = state.players.findIndex(pl => pl.id === undo.playerId)
      state.timerActive = false
      state.lastUndo = null
      break
    }
    case 'EDIT_SALE': {
      const { playerId, teamId, price } = body as { playerId: string; teamId: string; price: number }
      const p = state.players.find(pl => pl.id === playerId)
      if (p && p.status === 'sold') {
        const oldTeam = state.teams.find(t => t.id === p.soldTo)
        if (oldTeam) { oldTeam.spent -= (p.soldPrice ?? 0); oldTeam.players = oldTeam.players.filter(id => id !== playerId) }
        p.soldTo = teamId; p.soldPrice = price
        const newTeam = state.teams.find(t => t.id === teamId)
        if (newTeam) { newTeam.spent += price; newTeam.players.push(playerId) }
      }
      break
    }
    case 'EDIT_BASE_PRICE': {
      const { playerId, basePrice } = body as { playerId: string; basePrice: number }
      const p = state.players.find(pl => pl.id === playerId)
      if (p) p.basePrice = basePrice
      if (state.players[state.currentPlayerIndex]?.id === playerId) state.currentBid = basePrice
      break
    }
    case 'TOGGLE_MARQUEE': {
      const { playerId } = body as { playerId: string }
      const p = state.players.find(pl => pl.id === playerId)
      if (p) p.isMarquee = !p.isMarquee
      break
    }
    case 'TOGGLE_RESERVE': {
      const { playerId } = body as { playerId: string }
      const p = state.players.find(pl => pl.id === playerId)
      if (p) p.reservedBase = !p.reservedBase
      break
    }
    case 'SET_NOTE': {
      const { playerId, note } = body as { playerId: string; note: string }
      const p = state.players.find(pl => pl.id === playerId)
      if (p) p.auctioneerNote = note
      break
    }
    case 'BLOCK_TEAM': {
      const { teamId } = body as { teamId: string }
      const team = state.teams.find(t => t.id === teamId)
      if (team) team.blockedForCurrent = !team.blockedForCurrent
      break
    }
    case 'SET_AUTO_ADVANCE': {
      state.config.autoAdvanceSecs = (body.secs as number) ?? 0
      break
    }
    case 'SKIP': return doSkip(state, roomCode)
    case 'START_SECOND_ROUND': {
      state.players.forEach(p => { if (p.status === 'skipped') p.status = 'unsold' })
      state.currentPlayerIndex = -1; state.currentCategory = null; state.phase = 'second-round'
      break
    }
    case 'TOGGLE_WISHLIST': {
      const { teamId, playerId } = body as { teamId: string; playerId: string }
      const team = state.teams.find(t => t.id === teamId)
      if (team) {
        if (team.wishlist.includes(playerId)) team.wishlist = team.wishlist.filter(id => id !== playerId)
        else team.wishlist.push(playerId)
      }
      break
    }
    case 'SEND_MESSAGE': {
      const { text, toTeamId } = body as { text: string; toTeamId: string | null }
      if (!state.messages) state.messages = []
      state.messages.push({ id: makeCode(8), toTeamId: toTeamId || null, text, ts: Date.now() })
      if (state.messages.length > 50) state.messages = state.messages.slice(-50)
      break
    }
    case 'REGEN_JOIN_CODE': {
      const { teamId } = body as { teamId: string }
      const team = state.teams.find(t => t.id === teamId)
      if (!team) return NextResponse.json({ error: 'Team not found' }, { status: 404 })
      const newCode = makeCode(5)
      team.joinCode = newCode
      setRoom(state); broadcast(roomCode, state)
      return NextResponse.json({ ok: true, newCode })
    }
    case 'END_AUCTION': {
      state.phase = 'done'; state.timerActive = false
      break
    }
    default:
      return NextResponse.json({ error: `Unknown action: ${type}` }, { status: 400 })
  }

  setRoom(state); broadcast(roomCode, state)
  return NextResponse.json({ ok: true })
}

function doSell(state: ReturnType<typeof getRoom> & object, roomCode: string) {
  const st = state as NonNullable<ReturnType<typeof getRoom>>
  const player = currentPlayer(st)
  if (player && st.currentBidder) {
    st.lastUndo = { type: 'HAMMER', playerId: player.id, teamId: st.currentBidder, price: st.currentBid, playerPrevStatus: player.status, ts: Date.now() }
    player.status = 'sold'; player.soldTo = st.currentBidder; player.soldPrice = st.currentBid
    const team = st.teams.find(t => t.id === st.currentBidder)
    if (team) { team.spent += st.currentBid; team.players.push(player.id) }
  }
  st.timerActive = false; st.currentBidder = null
  setRoom(st); broadcast(roomCode, st)
  return NextResponse.json({ ok: true })
}

function doSkip(state: ReturnType<typeof getRoom> & object, roomCode: string) {
  const st = state as NonNullable<ReturnType<typeof getRoom>>
  const player = currentPlayer(st)
  if (player) player.status = 'skipped'
  st.timerActive = false; st.currentBidder = null
  setRoom(st); broadcast(roomCode, st)
  return NextResponse.json({ ok: true })
}
