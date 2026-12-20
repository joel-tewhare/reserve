import { createServer } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'

describe('reservation POST replay behaviour', () => {
  let closeServer: (() => Promise<void>) | null = null

  afterEach(async () => {
    if (closeServer) {
      await closeServer()
      closeServer = null
    }
  })

  it('does not automatically replay a POST after the handler commits and drops the response', async () => {
    let received = 0
    const server = createServer((req, res) => {
      if (req.method === 'POST') {
        received += 1
        req.resume()
        req.on('end', () => {
          res.destroy()
        })
        return
      }
      res.statusCode = 404
      res.end()
    })

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve())
    })
    const address = server.address()
    if (!address || typeof address === 'string') {
      throw new Error('Test server did not bind a TCP port')
    }
    closeServer = () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })

    await expect(
      fetch(`http://127.0.0.1:${address.port}/api/v1/experiments/reservations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ quantity: 1, requesterKind: 'generated' }),
      }),
    ).rejects.toThrow()

    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(received).toBe(1)
  })
})
