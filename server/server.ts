import express from 'express'
import eventRoutes from './routes/events.ts'
import reservationRoutes from './routes/reservations.ts'
import experimentReservationRoutes from './routes/experiment-reservations.ts'
import experimentRoutes from './routes/experiments.ts'
import { checkReadiness } from './db/readiness.ts'
import './runtime/identity.ts'

const server = express()

server.use(express.json())

server.get('/api/v1/health', (_req, res) => {
  res.json({ ok: true })
})

server.get('/api/v1/ready', async (_req, res) => {
  const ready = await checkReadiness()
  if (!ready) {
    res.status(503).json({ ok: false })
    return
  }
  res.json({ ok: true })
})

server.use('/api/v1/events', eventRoutes)
server.use('/api/v1/reservations', reservationRoutes)
server.use('/api/v1/experiments/reservations', experimentReservationRoutes)
server.use('/api/v1/experiments', experimentRoutes)

server.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error(error)
    res.status(500).json({
      message: 'Something went wrong',
      outcomeKind: 'unexpected_error',
    })
  },
)

export default server
