import pg from 'pg'
import {
  requireDatabaseUrl,
  requireTestDatabaseUrl,
  TEST_DATABASE,
} from '../server/db/config.ts'

async function main() {
  const demonstrationUrl = requireDatabaseUrl()
  requireTestDatabaseUrl()

  const client = new pg.Client({ connectionString: demonstrationUrl })
  await client.connect()
  try {
    const existing = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [TEST_DATABASE],
    )
    if (existing.rowCount === 0) {
      await client.query(`CREATE DATABASE ${TEST_DATABASE}`)
    }
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
