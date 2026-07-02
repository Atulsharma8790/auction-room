import { subscribe } from '@/lib/broadcast'
import { getRoom } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const code = (searchParams.get('room') ?? '').toUpperCase()
  const room = getRoom(code)
  if (!room) return new Response('Room not found', { status: 404 })

  const encoder = new TextEncoder()
  let unsub: () => void
  const body = new ReadableStream({
    start(ctrl) {
      // Send current state immediately on connect
      ctrl.enqueue(encoder.encode(`data: ${JSON.stringify(room)}\n\n`))
      unsub = subscribe(code, (payload) => {
        try { ctrl.enqueue(encoder.encode(payload)) } catch { /* client disconnected */ }
      })
    },
    cancel() { unsub?.() },
  })

  return new Response(body, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  })
}
