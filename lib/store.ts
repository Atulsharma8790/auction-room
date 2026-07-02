export type PlayerCategory = string

export interface Player {
  id: string
  name: string
  category: PlayerCategory
  nationality?: string
  basePrice: number
  photoUrl?: string
  extraFields: Record<string, string>
  status: 'unsold' | 'in-auction' | 'sold' | 'skipped'
  soldTo?: string
  soldPrice?: number
  isRetained?: boolean
  isMarquee?: boolean          // special reveal animation
  reservedBase?: boolean       // hide base price until first bid
  auctioneerNote?: string      // private note (auctioneer-only)
}

export interface Team {
  id: string
  name: string
  ownerName: string
  joinCode: string
  purse: number
  spent: number
  players: string[]
  wishlist: string[]
  minPlayers: number
  maxPlayers: number
  blockedForCurrent?: boolean  // blocked from bidding on current player
}

export type BidMode = 'owners' | 'auctioneer' | 'both'
export type AuctionPhase = 'setup' | 'live' | 'paused' | 'second-round' | 'done'

export interface AuctionConfig {
  timerEnabled: boolean
  timerDuration: number
  bidMode: BidMode
  currency: string
  priceUnit: string
  autoAdvanceSecs: number      // 0 = disabled; seconds to auto-draw next after sale
}

export interface AuctionMessage {
  id: string
  toTeamId: string | null
  text: string
  ts: number
}

export interface BidLogEntry {
  teamId: string
  teamName: string
  amount: number
  ts: number
}

export interface UndoEntry {
  type: 'HAMMER' | 'MANUAL_SELL'
  playerId: string
  teamId: string
  price: number
  playerPrevStatus: Player['status']
  ts: number
}

export interface AuctionState {
  roomCode: string
  auctioneerCode: string
  phase: AuctionPhase
  config: AuctionConfig
  players: Player[]
  teams: Team[]
  currentPlayerIndex: number
  currentCategory: string | null
  currentBid: number
  currentBidder: string | null
  timerSeconds: number
  timerActive: boolean
  pauseMessage: string
  categories: string[]
  messages: AuctionMessage[]
  bidLog: BidLogEntry[]        // bids for the current player in auction
  lastUndo: UndoEntry | null   // undo stack (single level)
  createdAt: number
}

declare global {
  // eslint-disable-next-line no-var
  var __auctionRooms: Map<string, AuctionState> | undefined
}
if (!globalThis.__auctionRooms) globalThis.__auctionRooms = new Map()
export const rooms = globalThis.__auctionRooms

export function getRoom(code: string): AuctionState | undefined {
  return rooms.get(code.toUpperCase())
}
export function setRoom(state: AuctionState) {
  rooms.set(state.roomCode, state)
}
export function makeCode(len = 5): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < len; i++) code += chars[Math.floor(Math.random() * chars.length)]
  return code
}
export function currentPlayer(state: AuctionState): Player | undefined {
  if (state.currentPlayerIndex < 0) return undefined
  return state.players[state.currentPlayerIndex]
}
export function bidIncrement(bid: number): number {
  if (bid < 20)  return 5
  if (bid < 50)  return 10
  if (bid < 200) return 25
  return 50
}
export function nextUnsoldIndex(state: AuctionState, fromIndex: number): number {
  for (let i = fromIndex; i < state.players.length; i++) {
    const p = state.players[i]
    if (p.status !== 'unsold') continue
    if (state.currentCategory && p.category !== state.currentCategory) continue
    return i
  }
  return -1
}
export function skippedPlayers(state: AuctionState): Player[] {
  return state.players.filter(p => p.status === 'skipped')
}
