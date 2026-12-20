import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { pool } from './pool.ts'
import { migrate } from './migrate.ts'
import { checkReadiness } from './readiness.ts'
import { DEMO_EVENT_ID, resetDemoEvent, seedDemoEvent } from './seed.ts'

describe('operational readiness against PostgreSQL', () => {
  beforeEach(async () => {
    await migrate()
    await resetDemoEvent()
  })

  afterAll(async () => {
    await migrate()
    await seedDemoEvent()
    await pool.end()
  })

  it('is ready when PostgreSQL, required schema and the demonstration event are present', async () => {
    await expect(checkReadiness()).resolves.toBe(true)
  })

  it('is not ready when a required reservation table is missing', async () => {
    await pool.query('DROP TABLE reservations')
    await expect(checkReadiness()).resolves.toBe(false)
  })

  it('is not ready when the booking-policy column is missing', async () => {
    await pool.query('ALTER TABLE experiment_runs DROP COLUMN booking_policy')
    await expect(checkReadiness()).resolves.toBe(false)
  })

  it('is not ready when the demonstration event is missing', async () => {
    await pool.query('DELETE FROM reservations WHERE event_id = $1', [
      DEMO_EVENT_ID,
    ])
    await pool.query('DELETE FROM experiment_runs WHERE event_id = $1', [
      DEMO_EVENT_ID,
    ])
    await pool.query('DELETE FROM events WHERE id = $1', [DEMO_EVENT_ID])
    await expect(checkReadiness()).resolves.toBe(false)
  })
})
