import server from './server.ts'
import { requireReservationHttpBase } from './runtime/config.ts'
import { processLifetimeIdentity, serviceIdentity } from './runtime/identity.ts'

const portValue = process.env.PORT?.trim()
if (!portValue) {
  throw new Error('PORT is required')
}
const PORT = Number(portValue)
if (!Number.isInteger(PORT) || PORT <= 0) {
  throw new Error('PORT must be a positive integer')
}

requireReservationHttpBase()

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(
    `Server listening on port ${PORT} as ${serviceIdentity} (${processLifetimeIdentity})`,
  )
})
