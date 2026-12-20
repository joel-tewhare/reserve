import pg from 'pg'
import { requireDatabaseUrl } from './config.ts'

const { Pool } = pg

export const pool = new Pool({ connectionString: requireDatabaseUrl() })

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error', error)
})

export async function withClient<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect()
  try {
    return await fn(client)
  } finally {
    client.release()
  }
}

export async function withTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  return withClient(async (client) => {
    await client.query('BEGIN')
    try {
      const result = await fn(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    }
  })
}
