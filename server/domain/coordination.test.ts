import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { pool } from '../db/pool.ts'
import { migrate } from '../db/migrate.ts'
import {
  acquireAdmission,
  blockAdmission,
  readAdmission,
} from '../db/admission.ts'
import {
  ordinaryResetDemoEvent,
  restoreTestDatabase,
  seedDemoEvent,
} from '../db/seed.ts'
import { allocateReservation } from './allocation.ts'
import { allocateDirectReservation } from './coordinated-allocation.ts'
import { DEMO_EVENT_ID } from '../db/demo-event.ts'
import { checkReadiness } from '../db/readiness.ts'
import {
  startTestHttpServer,
  stopTestHttpServer,
} from '../test/http-server.ts'

describe('distributed execution coordination and preservation', () => {
  let base = ''

  beforeAll(async () => {
    await migrate()
    base = await startTestHttpServer()
  })

  beforeEach(async () => {
    await restoreTestDatabase()
  })

  afterAll(async () => {
    await stopTestHttpServer()
    await pool.end()
  })

  it('refuses a racing ordinary reset once admission has been acquired', async () => {
    const acquired = await acquireAdmission()
    await allocateReservation(DEMO_EVENT_ID, 4, 'generated')
    const reset = ordinaryResetDemoEvent()
    await expect(reset).rejects.toThrow(
      'Ordinary reset is refused while demonstration admission is not idle',
    )
    const inventory = await pool.query<{ allocated: string }>(
      'SELECT COALESCE(SUM(quantity),0)::text AS allocated FROM reservations WHERE event_id = $1',
      [DEMO_EVENT_ID],
    )
    expect(Number(inventory.rows[0]?.allocated ?? 0)).toBe(4)
    expect(acquired.capability).toBeTruthy()
    const admission = await readAdmission()
    expect(admission?.state).toBe('admitted')
  })

  it('does not allow a direct reservation to commit after admission is acquired', async () => {
    const holder = await pool.connect()
    try {
      await holder.query('BEGIN')
      await holder.query(
        'SELECT event_id FROM demo_admission WHERE event_id = $1 FOR UPDATE',
        [DEMO_EVENT_ID],
      )

      const direct = allocateDirectReservation(DEMO_EVENT_ID, 2)
      await new Promise((resolve) => setTimeout(resolve, 50))
      await holder.query(
        `
          UPDATE demo_admission
          SET state = 'admitted',
              capability_hash = 'review-lock',
              updated_at = NOW()
          WHERE event_id = $1
        `,
        [DEMO_EVENT_ID],
      )
      await holder.query('COMMIT')

      await expect(direct).rejects.toThrow('Demonstration admission is not idle')
      const reservations = await pool.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM reservations WHERE event_id = $1',
        [DEMO_EVENT_ID],
      )
      expect(Number(reservations.rows[0]?.count ?? 0)).toBe(0)
    } finally {
      holder.release()
    }
  })

  it('races direct reservation allocation with admission acquisition', async () => {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await restoreTestDatabase()
      const [directResult, admissionResult] = await Promise.allSettled([
        allocateDirectReservation(DEMO_EVENT_ID, 2),
        acquireAdmission(),
      ])
      const admission = await readAdmission()
      const reservations = await pool.query<{ quantity: number }>(
        'SELECT quantity FROM reservations WHERE event_id = $1',
        [DEMO_EVENT_ID],
      )

      expect(admissionResult.status).toBe('fulfilled')
      expect(admission?.state).toBe('admitted')
      if (
        directResult.status === 'fulfilled' &&
        directResult.value.status === 'allocated'
      ) {
        expect(reservations.rows).toHaveLength(1)
        expect(reservations.rows[0]?.quantity).toBe(2)
      } else {
        expect(directResult.status).toBe('rejected')
        expect(reservations.rows).toHaveLength(0)
      }
    }
  })

  it('refuses overlapping experiment starts over HTTP', async () => {
    const payload = {
      userQuantity: 1,
      competingRequests: 40,
      concurrency: 8,
      bookingPolicy: 'standard',
      reset: true,
    }
    const [first, second] = await Promise.all([
      fetch(`${base}/experiments/runs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }),
      fetch(`${base}/experiments/runs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    ])
    const statuses = [first.status, second.status].sort()
    expect(statuses).toEqual([201, 409])
  })

  it('leaves admission protected when orchestration is interrupted before completion', async () => {
    const { capability } = await acquireAdmission()
    await expect(
      fetch(`${base}/experiments/runs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          userQuantity: 1,
          competingRequests: 2,
          concurrency: 1,
          bookingPolicy: 'standard',
        }),
      }).then((response) => response.status),
    ).resolves.toBe(409)

    const reset = await fetch(`${base}/events/demo/reset`, { method: 'POST' })
    expect(reset.status).toBe(409)
    const admission = await readAdmission()
    expect(admission?.state).toBe('admitted')
    await blockAdmission(capability)
    const blocked = await readAdmission()
    expect(blocked?.state).toBe('blocked')
    await seedDemoEvent()
    const afterInit = await readAdmission()
    expect(afterInit?.state).toBe('blocked')
  })

  it('preserves demonstration reservations across repeated initialisation while idle', async () => {
    await allocateReservation(DEMO_EVENT_ID, 3, 'interactive')
    const before = await pool.query<{ id: string }>(
      'SELECT id FROM reservations WHERE event_id = $1',
      [DEMO_EVENT_ID],
    )
    await seedDemoEvent()
    const after = await pool.query<{ id: string }>(
      'SELECT id FROM reservations WHERE event_id = $1',
      [DEMO_EVENT_ID],
    )
    expect(after.rows.map((row) => row.id)).toEqual(
      before.rows.map((row) => row.id),
    )
  })

  it('keeps liveness distinct from readiness and treats admitted state as ready', async () => {
    const health = await fetch(`${base}/health`)
    expect(health.status).toBe(200)
    await acquireAdmission()
    await expect(checkReadiness()).resolves.toBe(true)
    const ready = await fetch(`${base}/ready`)
    expect(ready.status).toBe(200)
  })

  it('does not enable nginx non-idempotent POST replay', () => {
    const nginx = readFileSync(new URL('../../nginx.conf', import.meta.url), 'utf8')
    expect(nginx).toContain('upstream reserve_api')
    expect(nginx).toContain('api-1:3000')
    expect(nginx).toContain('api-2:3000')
    expect(nginx).not.toContain('non_idempotent')
  })
})
