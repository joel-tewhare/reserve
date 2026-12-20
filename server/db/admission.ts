import type pg from 'pg'
import { pool, withTransaction } from './pool.ts'
import { DEMO_EVENT_ID } from './demo-event.ts'
import {
  capabilityMatches,
  generateCapability,
  hashCapability,
} from './capability.ts'

export type AdmissionState = 'idle' | 'admitted' | 'blocked'

export type AdmissionRecord = {
  eventId: string
  state: AdmissionState
  experimentRunId: string | null
  capabilityHash: string | null
}

type Queryable = {
  query: pg.Pool['query']
}

export class AdmissionError extends Error {
  readonly code:
    | 'not_idle'
    | 'not_admitted'
    | 'invalid_capability'
    | 'run_mismatch'
    | 'missing_record'
    | 'capability_mismatch'

  constructor(code: AdmissionError['code'], message: string) {
    super(message)
    this.code = code
  }
}

function mapAdmission(row: {
  event_id: string
  state: AdmissionState
  experiment_run_id: string | null
  capability_hash: string | null
}): AdmissionRecord {
  return {
    eventId: row.event_id,
    state: row.state,
    experimentRunId: row.experiment_run_id,
    capabilityHash: row.capability_hash,
  }
}

export async function ensureAdmissionRecord(
  client: Queryable = pool,
): Promise<void> {
  await client.query(
    `
      INSERT INTO demo_admission (event_id, state)
      VALUES ($1, 'idle')
      ON CONFLICT (event_id) DO NOTHING
    `,
    [DEMO_EVENT_ID],
  )
}

export async function readAdmission(
  client: Queryable = pool,
): Promise<AdmissionRecord | null> {
  const result = await client.query<{
    event_id: string
    state: AdmissionState
    experiment_run_id: string | null
    capability_hash: string | null
  }>(
    `
      SELECT event_id, state, experiment_run_id, capability_hash
      FROM demo_admission
      WHERE event_id = $1
    `,
    [DEMO_EVENT_ID],
  )
  const row = result.rows[0]
  return row ? mapAdmission(row) : null
}

async function lockAdmission(
  client: Queryable,
  mode: 'share' | 'update',
): Promise<AdmissionRecord> {
  const lock = mode === 'share' ? 'FOR SHARE' : 'FOR UPDATE'
  const result = await client.query<{
    event_id: string
    state: AdmissionState
    experiment_run_id: string | null
    capability_hash: string | null
  }>(
    `
      SELECT event_id, state, experiment_run_id, capability_hash
      FROM demo_admission
      WHERE event_id = $1
      ${lock}
    `,
    [DEMO_EVENT_ID],
  )
  const row = result.rows[0]
  if (!row) {
    throw new AdmissionError(
      'missing_record',
      'Demonstration admission record is missing',
    )
  }
  return mapAdmission(row)
}

export async function lockAdmissionForShare(
  client: Queryable,
): Promise<AdmissionRecord> {
  return lockAdmission(client, 'share')
}

export async function lockAdmissionForUpdate(
  client: Queryable,
): Promise<AdmissionRecord> {
  return lockAdmission(client, 'update')
}

export async function acquireAdmission(): Promise<{ capability: string }> {
  return withTransaction(async (client) => {
    const admission = await lockAdmissionForUpdate(client)
    if (admission.state !== 'idle') {
      throw new AdmissionError(
        'not_idle',
        'Demonstration admission is not idle',
      )
    }
    const capability = generateCapability()
    await client.query(
      `
        UPDATE demo_admission
        SET state = 'admitted',
            experiment_run_id = NULL,
            capability_hash = $2,
            updated_at = NOW()
        WHERE event_id = $1
      `,
      [DEMO_EVENT_ID, hashCapability(capability)],
    )
    return { capability }
  })
}

export async function assertAdmittedCapability(
  client: Queryable,
  capability: string,
): Promise<AdmissionRecord> {
  const admission = await lockAdmissionForShare(client)
  if (admission.state !== 'admitted') {
    throw new AdmissionError(
      'not_admitted',
      'Demonstration is not admitted',
    )
  }
  if (!capabilityMatches(capability, admission.capabilityHash)) {
    throw new AdmissionError(
      'invalid_capability',
      'Experiment orchestration authority is invalid',
    )
  }
  if (!admission.experimentRunId) {
    throw new AdmissionError(
      'run_mismatch',
      'Admitted demonstration has no current experiment run',
    )
  }
  return admission
}

export async function requireIdleAdmission(
  client: Queryable,
): Promise<AdmissionRecord> {
  const admission = await lockAdmissionForShare(client)
  if (admission.state !== 'idle') {
    throw new AdmissionError(
      'not_idle',
      'Demonstration admission is not idle',
    )
  }
  return admission
}

export async function requireOwnedAdmission(
  client: Queryable,
  capability: string,
): Promise<AdmissionRecord> {
  const admission = await lockAdmissionForUpdate(client)
  if (admission.state !== 'admitted') {
    throw new AdmissionError(
      'not_admitted',
      'Demonstration is not admitted',
    )
  }
  if (!capabilityMatches(capability, admission.capabilityHash)) {
    throw new AdmissionError(
      'capability_mismatch',
      'Experiment orchestration authority is invalid',
    )
  }
  return admission
}

export async function releaseAdmission(capability: string): Promise<void> {
  await withTransaction(async (client) => {
    await requireOwnedAdmission(client, capability)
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

export async function blockAdmission(capability: string): Promise<void> {
  await withTransaction(async (client) => {
    const admission = await lockAdmissionForUpdate(client)
    if (admission.state === 'idle') {
      return
    }
    if (
      admission.state === 'admitted' &&
      !capabilityMatches(capability, admission.capabilityHash)
    ) {
      throw new AdmissionError(
        'capability_mismatch',
        'Experiment orchestration authority is invalid',
      )
    }
    await client.query(
      `
        UPDATE demo_admission
        SET state = 'blocked',
            capability_hash = NULL,
            updated_at = NOW()
        WHERE event_id = $1
      `,
      [DEMO_EVENT_ID],
    )
  })
}
