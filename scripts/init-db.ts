import { migrate } from '../server/db/migrate.ts'
import { seedDemoEvent } from '../server/db/seed.ts'
import { pool } from '../server/db/pool.ts'

async function main() {
  await migrate()
  await seedDemoEvent()
  await pool.end()
  console.log('Database initialised.')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
