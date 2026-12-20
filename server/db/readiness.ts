import { pool } from './pool.ts'
import { DEMO_EVENT_ID } from './demo-event.ts'

export async function checkReadiness(): Promise<boolean> {
  try {
    await pool.query('SELECT 1')

    const event = await pool.query<{ id: string }>(
      `
        SELECT id, name, capacity
        FROM events
        WHERE id = $1
      `,
      [DEMO_EVENT_ID],
    )
    if (event.rowCount !== 1) {
      return false
    }

    await pool.query(`
      SELECT
        id,
        event_id,
        user_quantity,
        competing_requests,
        concurrency,
        booking_policy,
        created_at
      FROM experiment_runs
      LIMIT 0
    `)
    await pool.query(`
      SELECT
        id,
        event_id,
        quantity,
        requester_kind,
        experiment_run_id,
        created_at
      FROM reservations
      LIMIT 0
    `)

    const admission = await pool.query<{
      event_id: string
      state: string
    }>(
      `
        SELECT event_id, state, experiment_run_id, capability_hash, updated_at
        FROM demo_admission
        WHERE event_id = $1
      `,
      [DEMO_EVENT_ID],
    )
    if (admission.rowCount !== 1) {
      return false
    }
    const state = admission.rows[0]?.state
    if (state !== 'idle' && state !== 'admitted' && state !== 'blocked') {
      return false
    }

    return true
  } catch {
    return false
  }
}
