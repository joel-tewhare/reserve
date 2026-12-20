import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { pool } from '../db/pool.ts'
import { migrate } from '../db/migrate.ts'
import {
  acquireAdmission,
  readAdmission,
  releaseAdmission,
} from '../db/admission.ts'
import {
  ordinaryResetDemoEvent,
  resetAndCreateRun,
  restoreTestDatabase,
  seedDemoEvent,
} from '../db/seed.ts'
import { allocateDirectReservation } from './coordinated-allocation.ts'
import { DEMO_EVENT_ID } from '../db/demo-event.ts'
import { EXPERIMENT_CAPABILITY_HEADER } from '../runtime/config.ts'
import {
  startTestHttpServer,
  stopTestHttpServer,
} from '../test/http-server.ts'

describe('demonstration admission coordination', () => {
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

  it('allows only one concurrent admission acquisition', async () => {
    const results = await Promise.allSettled([
      acquireAdmission(),
      acquireAdmission(),
    ])
    const fulfilled = results.filter((result) => result.status === 'fulfilled')
    const rejected = results.filter((result) => result.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    const admission = await readAdmission()
    expect(admission?.state).toBe('admitted')
  })

  it('refuses ordinary reset while admission is not idle', async () => {
    await acquireAdmission()
    await expect(ordinaryResetDemoEvent()).rejects.toThrow(
      'Ordinary reset is refused while demonstration admission is not idle',
    )
    const admission = await readAdmission()
    expect(admission?.state).toBe('admitted')
  })

  it('does not let a concurrent ordinary reset clear an acquired admission', async () => {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await restoreTestDatabase()
      await pool.query(
        `
          INSERT INTO reservations (id, event_id, quantity, requester_kind)
          VALUES ($1, $2, 4, 'generated')
        `,
        [`00000000-0000-4000-8000-${String(attempt).padStart(12, '0')}`, DEMO_EVENT_ID],
      )

      const [resetResult, admissionResult] = await Promise.allSettled([
        ordinaryResetDemoEvent(),
        acquireAdmission(),
      ])
      const admission = await readAdmission()
      const remaining = await pool.query<{ count: string }>(
        'SELECT COUNT(*)::text AS count FROM reservations WHERE event_id = $1',
        [DEMO_EVENT_ID],
      )
      const reservationCount = Number(remaining.rows[0]?.count ?? 0)

      expect(admissionResult.status).toBe('fulfilled')
      if (resetResult.status === 'fulfilled') {
        expect(admission?.state).toBe('admitted')
        expect(reservationCount).toBe(0)
      } else {
        expect(String(resetResult.reason)).toContain(
          'Ordinary reset is refused while demonstration admission is not idle',
        )
        expect(admission?.state).toBe('admitted')
        expect(reservationCount).toBe(1)
      }
    }
  })

  it('refuses direct reservation allocation after admission is acquired', async () => {
    await acquireAdmission()
    await expect(allocateDirectReservation(DEMO_EVENT_ID, 1)).rejects.toThrow(
      'Demonstration admission is not idle',
    )
  })

  it('refuses missing, invalid and stale experiment reservation authority', async () => {
    const missing = await fetch(`${base}/experiments/reservations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ quantity: 1, requesterKind: 'generated' }),
    })
    expect(missing.status).toBe(403)

    const { capability } = await acquireAdmission()
    const invalid = await fetch(`${base}/experiments/reservations`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [EXPERIMENT_CAPABILITY_HEADER]: 'not-the-capability',
      },
      body: JSON.stringify({ quantity: 1, requesterKind: 'generated' }),
    })
    expect(invalid.status).toBe(403)

    await restoreTestDatabase()
    const stale = await fetch(`${base}/experiments/reservations`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [EXPERIMENT_CAPABILITY_HEADER]: capability,
      },
      body: JSON.stringify({ quantity: 1, requesterKind: 'generated' }),
    })
    expect(stale.status).toBe(403)
  })

  it('refuses a delayed experiment request after admission returns to idle', async () => {
    const { capability } = await acquireAdmission()
    await resetAndCreateRun({
      capability,
      experimentRunId: '11111111-1111-4111-8111-111111111111',
      userQuantity: 1,
      competingRequests: 0,
      concurrency: 1,
      bookingPolicy: 'standard',
      reset: true,
    })

    const accepted = await fetch(`${base}/experiments/reservations`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [EXPERIMENT_CAPABILITY_HEADER]: capability,
      },
      body: JSON.stringify({ quantity: 1, requesterKind: 'interactive' }),
    })
    expect(accepted.status).toBe(201)

    await releaseAdmission(capability)
    const delayed = await fetch(`${base}/experiments/reservations`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [EXPERIMENT_CAPABILITY_HEADER]: capability,
      },
      body: JSON.stringify({ quantity: 1, requesterKind: 'generated' }),
    })
    expect(delayed.status).toBe(403)
    const reservations = await pool.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM reservations WHERE event_id = $1',
      [DEMO_EVENT_ID],
    )
    expect(Number(reservations.rows[0]?.count ?? 0)).toBe(1)
    await expect(ordinaryResetDemoEvent()).resolves.toBeUndefined()
  })

  it('holds admission through a completed HTTP experiment and then returns to idle', async () => {
    const run = fetch(`${base}/experiments/runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        userQuantity: 2,
        competingRequests: 80,
        concurrency: 10,
        bookingPolicy: 'standard',
        reset: true,
      }),
    })

    let observedAdmitted = false
    let resetRefusedWhileAdmitted = false
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const admission = await readAdmission()
      if (admission?.state === 'admitted') {
        observedAdmitted = true
        const reset = await fetch(`${base}/events/demo/reset`, { method: 'POST' })
        resetRefusedWhileAdmitted = reset.status === 409
        break
      }
      await new Promise((resolve) => setTimeout(resolve, 25))
    }

    const response = await run
    expect(observedAdmitted).toBe(true)
    expect(resetRefusedWhileAdmitted).toBe(true)
    expect(response.status).toBe(201)
    const body = (await response.json()) as {
      evidence: { independentHttpRequests: boolean; issuedRequestCount: number }
    }
    expect(body.evidence.independentHttpRequests).toBe(true)
    expect(body.evidence.issuedRequestCount).toBe(81)
    const admission = await readAdmission()
    expect(admission?.state).toBe('idle')
    expect(admission?.capabilityHash).toBeNull()
  })

  it('preserves admitted state and capability hash across repeated initialisation', async () => {
    const { capability } = await acquireAdmission()
    const before = await readAdmission()
    await pool.query('UPDATE events SET capacity = 7 WHERE id = $1', [
      DEMO_EVENT_ID,
    ])
    await seedDemoEvent()
    const after = await readAdmission()
    const event = await pool.query<{ capacity: number }>(
      'SELECT capacity FROM events WHERE id = $1',
      [DEMO_EVENT_ID],
    )
    expect(after?.state).toBe('admitted')
    expect(after?.capabilityHash).toBe(before?.capabilityHash)
    expect(after?.experimentRunId).toBe(before?.experimentRunId)
    expect(event.rows[0]?.capacity).toBe(7)
    expect(capability).toBeTruthy()
  })

  it('blocks VIP when the personal reservation outcome is uncertain and does not issue competitors', async () => {
    const originalBase = process.env.RESERVATION_HTTP_BASE
    process.env.RESERVATION_HTTP_BASE = 'http://127.0.0.1:9/api/v1'
    const { runConcurrentReservationExperiment, ExperimentIncompleteError } =
      await import('./experiments.ts')

    try {
      await expect(
        runConcurrentReservationExperiment({
          userQuantity: 1,
          competingRequests: 5,
          concurrency: 2,
          bookingPolicy: 'vip',
        }),
      ).rejects.toBeInstanceOf(ExperimentIncompleteError)
    } finally {
      process.env.RESERVATION_HTTP_BASE = originalBase
    }
    const admission = await readAdmission()
    expect(admission?.state).toBe('blocked')
    const reservations = await pool.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM reservations',
    )
    expect(Number(reservations.rows[0]?.count ?? 0)).toBe(0)
    await expect(ordinaryResetDemoEvent()).rejects.toThrow()
  })
})
