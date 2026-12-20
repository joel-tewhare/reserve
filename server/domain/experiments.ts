import { randomUUID } from 'node:crypto'
import {
  EXPERIMENT_LIMITS,
  parseBookingPolicy,
  validateExperimentConfig,
} from '../../shared/experiment-config.ts'
import {
  acquireAdmission,
  blockAdmission,
  releaseAdmission,
} from '../db/admission.ts'
import { DEMO_EVENT_ID } from '../db/demo-event.ts'
import { resetAndCreateRun } from '../db/seed.ts'
import {
  EXPERIMENT_CAPABILITY_HEADER,
  requireReservationHttpBase,
} from '../runtime/config.ts'
import { serviceIdentity } from '../runtime/identity.ts'
import { pool } from '../db/pool.ts'
import { getEventInventory } from './inventory.ts'
import { reconcileEvent, summariseOutcomes } from './reconcile.ts'
import type {
  BookingPolicy,
  ExperimentConfig,
  ExperimentRequestOutcome,
  PersonalOutcome,
  RequesterKind,
} from './types.ts'

export { EXPERIMENT_LIMITS, validateExperimentConfig, parseBookingPolicy }

export class ExperimentIncompleteError extends Error {
  readonly admissionState: 'admitted' | 'blocked'
  readonly personalOutcome: PersonalOutcome | null

  constructor(
    message: string,
    admissionState: 'admitted' | 'blocked',
    personalOutcome: PersonalOutcome | null = null,
  ) {
    super(message)
    this.admissionState = admissionState
    this.personalOutcome = personalOutcome
  }
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let nextIndex = 0

  async function runWorker() {
    while (true) {
      const current = nextIndex
      nextIndex += 1
      if (current >= items.length) return
      results[current] = await worker(items[current], current)
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => runWorker(),
  )
  await Promise.all(workers)
  return results
}

function shuffleJobs<T>(jobs: T[]): T[] {
  const copy = [...jobs]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function asPersonalOutcome(
  outcome: ExperimentRequestOutcome | null,
): PersonalOutcome | null {
  if (!outcome || outcome.kind !== 'interactive') {
    return null
  }
  return outcome as PersonalOutcome
}

async function issueReservationRequest(
  capability: string,
  quantity: number,
  kind: RequesterKind,
): Promise<ExperimentRequestOutcome> {
  const base = requireReservationHttpBase()
  try {
    const response = await fetch(`${base}/experiments/reservations`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [EXPERIMENT_CAPABILITY_HEADER]: capability,
      },
      body: JSON.stringify({ quantity, requesterKind: kind }),
    })

    let body: {
      outcome?: {
        status?: string
        reservationId?: string
        quantity?: number
        reason?: 'insufficient_inventory' | 'invalid_quantity'
        available?: number
      }
      processIdentity?: string
      serviceIdentity?: string
    } = {}
    try {
      body = (await response.json()) as typeof body
    } catch {
      return {
        kind,
        status: 'uncertain',
        quantity,
        message: 'Reservation response was not usable.',
      }
    }

    const processIdentity =
      typeof body.processIdentity === 'string' ? body.processIdentity : undefined
    const handlingServiceIdentity =
      typeof body.serviceIdentity === 'string' ? body.serviceIdentity : undefined

    if (
      response.status === 201 &&
      body.outcome?.status === 'allocated' &&
      typeof body.outcome.reservationId === 'string'
    ) {
      return {
        kind,
        status: 'allocated',
        reservationId: body.outcome.reservationId,
        quantity: body.outcome.quantity ?? quantity,
        processIdentity,
        serviceIdentity: handlingServiceIdentity,
      }
    }

    if (
      (response.status === 409 || response.status === 400) &&
      body.outcome?.status === 'rejected' &&
      (body.outcome.reason === 'insufficient_inventory' ||
        body.outcome.reason === 'invalid_quantity')
    ) {
      return {
        kind,
        status: 'rejected',
        reason: body.outcome.reason,
        quantity: body.outcome.quantity ?? quantity,
        available: body.outcome.available ?? 0,
        processIdentity,
        serviceIdentity: handlingServiceIdentity,
      }
    }

    if (response.status >= 500) {
      return {
        kind,
        status: 'uncertain',
        quantity,
        message: 'Reservation handler did not return an authoritative outcome.',
      }
    }

    return {
      kind,
      status: 'error',
      quantity,
      message: 'Reservation request was refused without an allocation outcome.',
      processIdentity,
      serviceIdentity: handlingServiceIdentity,
    }
  } catch (error) {
    return {
      kind,
      status: 'uncertain',
      quantity,
      message:
        error instanceof Error
          ? error.message
          : 'Reservation request did not return a usable response.',
    }
  }
}

function collectParticipation(outcomes: ExperimentRequestOutcome[]) {
  const processIdentities = [
    ...new Set(
      outcomes
        .filter(
          (outcome) =>
            outcome.status === 'allocated' || outcome.status === 'rejected',
        )
        .map((outcome) => outcome.processIdentity)
        .filter((value): value is string => Boolean(value)),
    ),
  ]
  const serviceIdentities = [
    ...new Set(
      outcomes
        .filter(
          (outcome) =>
            outcome.status === 'allocated' || outcome.status === 'rejected',
        )
        .map((outcome) => outcome.serviceIdentity)
        .filter((value): value is string => Boolean(value)),
    ),
  ]

  return {
    processIdentities,
    serviceIdentities,
    participatingProcessCount: processIdentities.length,
    moreThanOneProcessParticipated: processIdentities.length > 1,
  }
}

export async function runConcurrentReservationExperiment(
  config: ExperimentConfig,
  options: { reset?: boolean; eventId?: string } = {},
) {
  const validationError = validateExperimentConfig(config)
  if (validationError) {
    throw new Error(validationError)
  }

  const bookingPolicy: BookingPolicy =
    parseBookingPolicy(config.bookingPolicy) ?? 'standard'
  const normalisedConfig: ExperimentConfig = {
    ...config,
    bookingPolicy,
  }

  const eventId = options.eventId ?? DEMO_EVENT_ID
  const { capability } = await acquireAdmission()

  const experimentRunId = randomUUID()
  try {
    await resetAndCreateRun({
      capability,
      experimentRunId,
      userQuantity: normalisedConfig.userQuantity,
      competingRequests: normalisedConfig.competingRequests,
      concurrency: normalisedConfig.concurrency,
      bookingPolicy,
      reset: options.reset !== false,
    })
  } catch (error) {
    throw new ExperimentIncompleteError(
      error instanceof Error
        ? `Experiment admission was acquired, but reset or run creation failed: ${error.message}`
        : 'Experiment admission was acquired, but reset or run creation failed.',
      'admitted',
    )
  }

  const inventoryBefore = await getEventInventory(eventId)
  if (!inventoryBefore) {
    await blockAdmission(capability)
    throw new ExperimentIncompleteError(
      `Event not found: ${eventId}`,
      'blocked',
    )
  }

  type Job = { kind: RequesterKind; quantity: number }
  const interactiveJob: Job = {
    kind: 'interactive',
    quantity: normalisedConfig.userQuantity,
  }
  const competitorJobs: Job[] = Array.from(
    { length: normalisedConfig.competingRequests },
    () => ({
      kind: 'generated' as const,
      quantity: 1,
    }),
  )

  let outcomes: ExperimentRequestOutcome[]

  if (bookingPolicy === 'vip') {
    const personalOutcome = await issueReservationRequest(
      capability,
      interactiveJob.quantity,
      interactiveJob.kind,
    )
    if (personalOutcome.status === 'uncertain') {
      await blockAdmission(capability)
      throw new ExperimentIncompleteError(
        'The personal VIP reservation outcome is uncertain. Competing requests were not issued.',
        'blocked',
        asPersonalOutcome(personalOutcome),
      )
    }
    const competitorOutcomes =
      competitorJobs.length === 0
        ? []
        : await mapPool(competitorJobs, normalisedConfig.concurrency, (job) =>
            issueReservationRequest(capability, job.quantity, job.kind),
          )
    outcomes = [personalOutcome, ...competitorOutcomes]
  } else {
    const jobs = shuffleJobs([interactiveJob, ...competitorJobs])
    outcomes = await mapPool(jobs, normalisedConfig.concurrency, (job) =>
      issueReservationRequest(capability, job.quantity, job.kind),
    )
  }

  const personalOutcome =
    outcomes.find((outcome) => outcome.kind === 'interactive') ?? null
  const summary = summariseOutcomes(outcomes)
  const uncertain = outcomes.some((outcome) => outcome.status === 'uncertain')

  if (uncertain) {
    await blockAdmission(capability)
    throw new ExperimentIncompleteError(
      'One or more reservation outcomes are uncertain. The demonstration remains blocked.',
      'blocked',
      asPersonalOutcome(personalOutcome),
    )
  }

  let reconciliation
  try {
    reconciliation = await reconcileEvent(
      eventId,
      summary.allocatedTicketQuantity,
    )
  } catch (error) {
    await blockAdmission(capability)
    throw new ExperimentIncompleteError(
      error instanceof Error
        ? `Reconciliation failed: ${error.message}`
        : 'Reconciliation failed.',
      'blocked',
      asPersonalOutcome(personalOutcome),
    )
  }

  const runAllocated = await pool.query<{ allocated: string }>(
    `
      SELECT COALESCE(SUM(quantity), 0)::text AS allocated
      FROM reservations
      WHERE experiment_run_id = $1
    `,
    [experimentRunId],
  )
  const runAllocatedTickets = Number(runAllocated.rows[0]?.allocated ?? 0)
  const leftoverAllocated =
    options.reset === false ? inventoryBefore.allocatedTickets : 0
  const leftoverCount =
    options.reset === false ? inventoryBefore.successfulReservationCount : 0
  if (
    reconciliation.oversold ||
    runAllocatedTickets !== summary.allocatedTicketQuantity ||
    (options.reset !== false && !reconciliation.balances) ||
    (options.reset === false &&
      (reconciliation.allocatedTicketQuantity !==
        leftoverAllocated + summary.allocatedTicketQuantity ||
        reconciliation.successfulReservationCount !==
          leftoverCount + summary.successfulReservationCount))
  ) {
    await blockAdmission(capability)
    throw new ExperimentIncompleteError(
      'Reconciliation did not confirm this run against PostgreSQL inventory.',
      'blocked',
      asPersonalOutcome(personalOutcome),
    )
  }

  const inventoryAfter = await getEventInventory(eventId)
  await releaseAdmission(capability)

  const participation = collectParticipation(outcomes)

  return {
    experimentRunId,
    config: normalisedConfig,
    inventoryBefore,
    inventoryAfter,
    personalOutcome,
    outcomes,
    summary,
    reconciliation,
    correctness: {
      noOversell: !reconciliation.oversold,
      balances: reconciliation.balances,
      unexpectedErrorCount: summary.unexpectedErrorCount,
    },
    evidence: {
      independentHttpRequests: true,
      issuedRequestCount: outcomes.length,
      authoritativeOutcomeCount: outcomes.filter(
        (outcome) =>
          outcome.status === 'allocated' || outcome.status === 'rejected',
      ).length,
      uncertainOutcomeCount: summary.uncertainOutcomeCount,
      orchestratorServiceIdentity: serviceIdentity,
      ...participation,
      recordedPolicy: bookingPolicy,
    },
  }
}
