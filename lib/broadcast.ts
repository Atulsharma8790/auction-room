// SSE subscriber registry per room
declare global {
  // eslint-disable-next-line no-var
  var __auctionSubs: Map<string, Set<(data: string) => void>> | undefined
}
if (!globalThis.__auctionSubs) globalThis.__auctionSubs = new Map()
const subs = globalThis.__auctionSubs

export function subscribe(roomCode: string, fn: (data: string) => void): () => void {
  if (!subs.has(roomCode)) subs.set(roomCode, new Set())
  subs.get(roomCode)!.add(fn)
  return () => subs.get(roomCode)?.delete(fn)
}

export function broadcast(roomCode: string, data: unknown) {
  const payload = `data: ${JSON.stringify(data)}\n\n`
  subs.get(roomCode)?.forEach(fn => fn(payload))
}
