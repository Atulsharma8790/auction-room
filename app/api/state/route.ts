import { NextResponse } from 'next/server'
import { getRoom } from '@/lib/store'

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const code = searchParams.get('room') ?? ''
  const room = getRoom(code)
  if (!room) return NextResponse.json({ error: 'Room not found' }, { status: 404 })
  return NextResponse.json(room)
}
