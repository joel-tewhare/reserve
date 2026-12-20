import { pool } from './pool.ts'
import { DEMO_EVENT_ID } from './seed.ts'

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

    return true
  } catch {
    return false
  }
}
