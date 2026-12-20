import type pg from 'pg'
import { pool, withTransaction } from './pool.ts'
import {
  DEMO_EVENT_CAPACITY,
  DEMO_EVENT_ID,
  DEMO_EVENT_NAME,
} from './demo-event.ts'
import {
  AdmissionError,
  ensureAdmissionRecord,
  lockAdmissionForUpdate,
  requireOwnedAdmission,
} from './admission.ts'
import { databaseName, requireDatabaseUrl, TEST_DATABASE } from './config.ts'

export { DEMO_EVENT_CAPACITY, DEMO_EVENT_ID, DEMO_EVENT_NAME }

export async function seedDemoEvent(
  client: pg.Pool | pg.PoolClient = pool,
): Promise<void> {
  const ownsTransaction = client === pool
  const run = async (queryable: pg.Pool | pg.PoolClient) => {
    await queryable.query(
      `
        INSERT INTO events (id, name, capacity)
        VALUES ($1, $2, $3)
        ON CONFLICT (id) DO NOTHING
      `,
      [DEMO_EVENT_ID, DEMO_EVENT_NAME, DEMO_EVENT_CAPACITY],
    )
    await ensureAdmissionRecord(queryable)
    const admission = await lockAdmissionForUpdate(queryable)
    if (admission.state === 'idle') {
      await queryable.query(
        `
          UPDATE events
          SET name = $2,
              capacity = $3
          WHERE id = $1
        `,
        [DEMO_EVENT_ID, DEMO_EVENT_NAME, DEMO_EVENT_CAPACITY],
      )
    }
  }

  if (ownsTransaction) {
    await withTransaction(async (transactionClient) => {
      await run(transactionClient)
    })
    return
  }

  await run(client)
}

export async function resetDemoRecords(
  client: pg.Pool | pg.PoolClient | pg.Client,
): Promise<void> {
  await client.query(
    `
      UPDATE demo_admission
      SET experiment_run_id = NULL
      WHERE event_id = $1
    `,
    [DEMO_EVENT_ID],
  )
  await client.query('DELETE FROM reservations WHERE event_id = $1', [
    DEMO_EVENT_ID,
  ])
  await client.query('DELETE FROM experiment_runs WHERE event_id = $1', [
    DEMO_EVENT_ID,
  ])
  await client.query(
    `
      INSERT INTO events (id, name, capacity)
      VALUES ($1, $2, $3)
      ON CONFLICT (id) DO UPDATE
      SET name = EXCLUDED.name,
          capacity = EXCLUDED.capacity
    `,
    [DEMO_EVENT_ID, DEMO_EVENT_NAME, DEMO_EVENT_CAPACITY],
  )
}

export async function ordinaryResetDemoEvent(): Promise<void> {
  await withTransaction(async (client) => {
    const admission = await lockAdmissionForUpdate(client)
    if (admission.state !== 'idle') {
      throw new AdmissionError(
        'not_idle',
        'Ordinary reset is refused while demonstration admission is not idle',
      )
    }
    await resetDemoRecords(client)
  })
}

export async function resetDemoEvent(): Promise<void> {
  await ordinaryResetDemoEvent()
}

export async function resetAndCreateRun(input: {
  capability: string
  experimentRunId: string
  userQuantity: number
  competingRequests: number
  concurrency: number
  bookingPolicy: string
  reset: boolean
}): Promise<void> {
  await withTransaction(async (client) => {
    await requireOwnedAdmission(client, input.capability)
    if (input.reset) {
      await resetDemoRecords(client)
    }
    await client.query(
      `
        INSERT INTO experiment_runs
          (id, event_id, user_quantity, competing_requests, concurrency, booking_policy)
        VALUES ($1, $2, $3, $4, $5, $6)
      `,
      [
        input.experimentRunId,
        DEMO_EVENT_ID,
        input.userQuantity,
        input.competingRequests,
        input.concurrency,
        input.bookingPolicy,
      ],
    )
    await client.query(
      `
        UPDATE demo_admission
        SET experiment_run_id = $2,
            updated_at = NOW()
        WHERE event_id = $1
      `,
      [DEMO_EVENT_ID, input.experimentRunId],
    )
  })
}

export async function restoreTestDatabase(): Promise<void> {
  const name = databaseName(requireDatabaseUrl())
  if (name !== TEST_DATABASE) {
    throw new Error('Test restoration may target only the isolated test database')
  }

  await withTransaction(async (client) => {
    await client.query(
      `
        INSERT INTO events (id, name, capacity)
        VALUES ($1, $2, $3)
        ON CONFLICT (id) DO NOTHING
      `,
      [DEMO_EVENT_ID, DEMO_EVENT_NAME, DEMO_EVENT_CAPACITY],
    )
    await ensureAdmissionRecord(client)
    await lockAdmissionForUpdate(client)
    await resetDemoRecords(client)
    await client.query(
      `
        UPDATE demo_admission
        SET state = 'idle',
            experiment_run_id = NULL,
            capability_hash = NULL,
            updated_at = NOW()
        WHERE event_id = $1
      `,
      [DEMO_EVENT_ID],
    )
  })
}
