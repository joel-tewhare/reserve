import { migrate } from '../server/db/migrate.ts'
import { ordinaryResetDemoEvent, seedDemoEvent } from '../server/db/seed.ts'
import { pool } from '../server/db/pool.ts'

async function main() {
  await migrate()
  await seedDemoEvent()
  await ordinaryResetDemoEvent()
  await pool.end()
  console.log('Demo event reset to known initial conditions.')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
