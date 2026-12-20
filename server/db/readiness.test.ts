import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { pool } from './pool.ts'
import { migrate } from './migrate.ts'
import { checkReadiness } from './readiness.ts'
import { acquireAdmission } from './admission.ts'
import { DEMO_EVENT_ID, restoreTestDatabase, seedDemoEvent } from './seed.ts'

describe('operational readiness against PostgreSQL', () => {
  beforeEach(async () => {
    await migrate()
    await restoreTestDatabase()
  })

  afterAll(async () => {
    await migrate()
    await restoreTestDatabase()
    await seedDemoEvent()
    await pool.end()
  })

  it('is ready when PostgreSQL, required schema, demonstration event and admission record are present', async () => {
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
    await pool.query('DELETE FROM demo_admission WHERE event_id = $1', [
      DEMO_EVENT_ID,
    ])
    await pool.query('DELETE FROM events WHERE id = $1', [DEMO_EVENT_ID])
    await expect(checkReadiness()).resolves.toBe(false)
  })

  it('is not ready when the admission relation is missing', async () => {
    await pool.query('DROP TABLE demo_admission')
    await expect(checkReadiness()).resolves.toBe(false)
  })

  it('is not ready when the demonstration admission record is missing', async () => {
    await pool.query('DELETE FROM demo_admission WHERE event_id = $1', [
      DEMO_EVENT_ID,
    ])
    await expect(checkReadiness()).resolves.toBe(false)
  })

  it('remains ready when demonstration admission is admitted', async () => {
    await acquireAdmission()
    await expect(checkReadiness()).resolves.toBe(true)
  })
})
