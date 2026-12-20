import { pool } from './pool.ts'
import { DEMO_EVENT_ID } from './seed.ts'

export async function checkReadiness(): Promise<boolean> {
  try {
    await pool.query('SELECT 1')
    const result = await pool.query<{ id: string }>(
      'SELECT id FROM events WHERE id = $1',
      [DEMO_EVENT_ID],
    )
    return result.rowCount === 1
  } catch {
    return false
  }
}
