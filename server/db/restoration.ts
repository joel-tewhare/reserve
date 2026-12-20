import pg from 'pg'
import { requireDatabaseUrl } from './config.ts'
import { lockAdmissionForUpdate, readAdmission } from './admission.ts'
import { DEMO_EVENT_ID, resetDemoRecords } from './seed.ts'

export type RestorationResult =
  | {
      status: 'restored'
      admissionState: 'idle'
    }
  | {
      status: 'refused'
      reason: string
    }
  | {
      status: 'failed'
      reason: string
      admissionState: string | null
    }
  | {
      status: 'uncertain'
      reason: string
      admissionState: string | null
    }

async function otherSessions(client: pg.Client): Promise<number> {
  const result = await client.query<{ count: string }>(
    `
      SELECT COUNT(*)::text AS count
      FROM pg_stat_activity
      WHERE datname = current_database()
        AND pid <> pg_backend_pid()
    `,
  )
  return Number(result.rows[0]?.count ?? 0)
}

export async function inspectDemonstrationState(client: pg.Client): Promise<{
  admissionState: string | null
  reservationCount: number
  runCount: number
  capacity: number | null
  allocatedTickets: number
}> {
  const admission = await readAdmission(client)
  const reservations = await client.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM reservations WHERE event_id = $1',
    [DEMO_EVENT_ID],
  )
  const runs = await client.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM experiment_runs WHERE event_id = $1',
    [DEMO_EVENT_ID],
  )
  const event = await client.query<{
    capacity: number
    allocated: string
  }>(
    `
      SELECT
        e.capacity,
        COALESCE(SUM(r.quantity), 0)::text AS allocated
      FROM events e
      LEFT JOIN reservations r ON r.event_id = e.id
      WHERE e.id = $1
      GROUP BY e.capacity
    `,
    [DEMO_EVENT_ID],
  )
  return {
    admissionState: admission?.state ?? null,
    reservationCount: Number(reservations.rows[0]?.count ?? 0),
    runCount: Number(runs.rows[0]?.count ?? 0),
    capacity: event.rows[0]?.capacity ?? null,
    allocatedTickets: Number(event.rows[0]?.allocated ?? 0),
  }
}

function isRestoredIdle(state: Awaited<ReturnType<typeof inspectDemonstrationState>>) {
  return (
    state.admissionState === 'idle' &&
    state.reservationCount === 0 &&
    state.runCount === 0 &&
    state.allocatedTickets === 0
  )
}

async function reconnectAndInspect(
  connectionString: string,
): Promise<Awaited<ReturnType<typeof inspectDemonstrationState>> | null> {
  const client = new pg.Client({ connectionString })
  try {
    await client.connect()
    return await inspectDemonstrationState(client)
  } catch {
    return null
  } finally {
    try {
      await client.end()
    } catch {
      // Ignore close failures after an interrupted restoration.
    }
  }
}

export async function restoreDemonstration(): Promise<RestorationResult> {
  const connectionString = requireDatabaseUrl()
  const client = new pg.Client({ connectionString })
  await client.connect()

  try {
    const sessions = await otherSessions(client)
    if (sessions > 0) {
      return {
        status: 'refused',
        reason:
          'Restoration refused because other database sessions are still connected. Stop allocating API processes and retry. This session check is a point-in-time observation, not a permanent exclusion guarantee.',
      }
    }

    let commitAttempted = false
    try {
      await client.query('BEGIN')
      const admission = await lockAdmissionForUpdate(client)
      if (admission.state !== 'admitted' && admission.state !== 'blocked') {
        await client.query('ROLLBACK')
        return {
          status: 'refused',
          reason:
            'Exceptional restoration is only valid when demonstration admission is admitted or blocked.',
        }
      }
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
      commitAttempted = true
      await client.query('COMMIT')
    } catch (error) {
      try {
        await client.query('ROLLBACK')
      } catch {
        // Connection may already be lost.
      }

      const inspected =
        (await inspectDemonstrationState(client).catch(() => null)) ??
        (await reconnectAndInspect(connectionString))

      if (!inspected) {
        return {
          status: 'uncertain',
          reason:
            'Restoration outcome is uncertain because authoritative state could not be established after interruption.',
          admissionState: null,
        }
      }

      if (isRestoredIdle(inspected)) {
        return {
          status: 'restored',
          admissionState: 'idle',
        }
      }

      if (
        !commitAttempted &&
        (inspected.admissionState === 'admitted' ||
          inspected.admissionState === 'blocked')
      ) {
        return {
          status: 'failed',
          reason:
            error instanceof Error
              ? error.message
              : 'Restoration failed and admission remains protected.',
          admissionState: inspected.admissionState,
        }
      }

      return {
        status: 'uncertain',
        reason:
          'Restoration outcome is uncertain because persistent admission and demonstration state could not be confirmed after commit was attempted or the connection was interrupted.',
        admissionState: inspected.admissionState,
      }
    }

    const confirmed =
      (await inspectDemonstrationState(client).catch(() => null)) ??
      (await reconnectAndInspect(connectionString))

    if (confirmed && isRestoredIdle(confirmed)) {
      return {
        status: 'restored',
        admissionState: 'idle',
      }
    }

    return {
      status: 'uncertain',
      reason:
        'Restoration commit completed without a confirmed idle demonstration state.',
      admissionState: confirmed?.admissionState ?? null,
    }
  } finally {
    try {
      await client.end()
    } catch {
      // Ignore close failures after restoration.
    }
  }
}
