import { withTransaction } from '../db/pool.ts'
import { DEMO_EVENT_ID } from '../db/demo-event.ts'
import {
  assertAdmittedCapability,
  requireIdleAdmission,
} from '../db/admission.ts'
import {
  allocateWithClient,
  validateQuantity,
} from './allocation.ts'
import type { AllocationOutcome, RequesterKind } from './types.ts'

function invalidQuantityOutcome(
  eventId: string,
  quantity: number,
  requesterKind: RequesterKind,
): AllocationOutcome {
  return {
    status: 'rejected',
    reason: 'invalid_quantity',
    eventId,
    quantity,
    requesterKind,
    available: 0,
  }
}

export async function allocateDirectReservation(
  eventId: string,
  quantity: number,
): Promise<AllocationOutcome> {
  if (!validateQuantity(quantity)) {
    return invalidQuantityOutcome(eventId, quantity, 'interactive')
  }

  return withTransaction(async (client) => {
    await requireIdleAdmission(client)
    return allocateWithClient(client, eventId, quantity, 'interactive')
  })
}

export async function allocateExperimentReservation(
  capability: string,
  quantity: number,
  requesterKind: RequesterKind,
): Promise<AllocationOutcome> {
  if (!validateQuantity(quantity)) {
    return invalidQuantityOutcome(DEMO_EVENT_ID, quantity, requesterKind)
  }

  return withTransaction(async (client) => {
    const admission = await assertAdmittedCapability(client, capability)
    return allocateWithClient(
      client,
      DEMO_EVENT_ID,
      quantity,
      requesterKind,
      admission.experimentRunId,
    )
  })
}
