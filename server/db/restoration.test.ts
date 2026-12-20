import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import pg from 'pg'
import { pool } from './pool.ts'
import { migrate } from './migrate.ts'
import { acquireAdmission, readAdmission } from './admission.ts'
import { restoreTestDatabase } from './seed.ts'
import { restoreDemonstration } from './restoration.ts'
import { requireDatabaseUrl } from './config.ts'
import { DEMO_EVENT_ID } from './demo-event.ts'

async function withStandaloneClient<T>(
  fn: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const client = new pg.Client({ connectionString: requireDatabaseUrl() })
  await client.connect()
  try {
    return await fn(client)
  } finally {
    await client.end()
  }
}

describe('exceptional demonstration restoration', () => {
  beforeEach(async () => {
    await migrate()
    await restoreTestDatabase()
  })

  afterAll(async () => {
    try {
      await pool.end()
    } catch {
      // The success path ends the shared pool before restoration.
    }
  })

  it('refuses restoration while other database sessions remain connected', async () => {
    await acquireAdmission()
    const result = await restoreDemonstration()
    expect(result.status).toBe('refused')
    const admission = await readAdmission()
    expect(admission?.state).toBe('admitted')
  })

  it('leaves admission protected when restoration is interrupted before commit', async () => {
    await acquireAdmission()
    const client = new pg.Client({ connectionString: requireDatabaseUrl() })
    await client.connect()
    try {
      await client.query('BEGIN')
      await client.query(
        `SELECT event_id FROM demo_admission WHERE event_id = $1 FOR UPDATE`,
        ['demo-summit'],
      )
      await client.query('DELETE FROM reservations WHERE event_id = $1', [
        'demo-summit',
      ])
    } finally {
      await client.end()
    }

    const admission = await readAdmission()
    expect(admission?.state).toBe('admitted')
  })

  it('restores admitted and blocked demonstrations after other sessions are closed', async () => {
    await acquireAdmission()
    await pool.end()

    const admittedRestore = await restoreDemonstration()
    expect(admittedRestore.status).toBe('restored')

    await withStandaloneClient(async (client) => {
      const admission = await readAdmission(client)
      expect(admission?.state).toBe('idle')
      await client.query(
        `
          UPDATE demo_admission
          SET state = 'blocked',
              experiment_run_id = NULL,
              capability_hash = NULL,
              updated_at = NOW()
          WHERE event_id = $1
        `,
        [DEMO_EVENT_ID],
      )
    })

    const blockedRestore = await restoreDemonstration()
    expect(blockedRestore.status).toBe('restored')

    await withStandaloneClient(async (client) => {
      const admission = await readAdmission(client)
      expect(admission?.state).toBe('idle')
      expect(admission?.capabilityHash).toBeNull()
    })

    const idleRestore = await restoreDemonstration()
    expect(idleRestore.status).toBe('refused')
  })
})
