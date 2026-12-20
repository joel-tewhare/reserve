import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import server from '../server.ts'

let listening: Server | null = null

export async function startTestHttpServer(): Promise<string> {
  if (listening) {
    const address = listening.address() as AddressInfo
    return `http://127.0.0.1:${address.port}/api/v1`
  }

  listening = await new Promise<Server>((resolve, reject) => {
    const started = server.listen(0, '127.0.0.1', () => resolve(started))
    started.on('error', reject)
  })
  const address = listening.address() as AddressInfo
  const base = `http://127.0.0.1:${address.port}/api/v1`
  process.env.RESERVATION_HTTP_BASE = base
  return base
}

export async function stopTestHttpServer(): Promise<void> {
  if (!listening) return
  const current = listening
  listening = null
  await new Promise<void>((resolve, reject) => {
    current.close((error) => (error ? reject(error) : resolve()))
  })
}
