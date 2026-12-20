import { Router } from 'express'
import { StatusCodes } from 'http-status-codes'
import { AdmissionError } from '../db/admission.ts'
import { allocateExperimentReservation } from '../domain/coordinated-allocation.ts'
import { getEventInventory } from '../domain/inventory.ts'
import { DEMO_EVENT_ID } from '../db/demo-event.ts'
import { EXPERIMENT_CAPABILITY_HEADER } from '../runtime/config.ts'
import {
  processLifetimeIdentity,
  serviceIdentity,
} from '../runtime/identity.ts'
import type { RequesterKind } from '../domain/types.ts'

const router = Router()

function parseRequesterKind(value: unknown): RequesterKind | null {
  if (value === 'interactive' || value === 'generated') {
    return value
  }
  return null
}

router.post('/', async (req, res, next) => {
  try {
    const capabilityHeader = req.header(EXPERIMENT_CAPABILITY_HEADER)
    const requesterKind = parseRequesterKind(req.body?.requesterKind)
    if (!requesterKind) {
      res.status(StatusCodes.BAD_REQUEST).json({
        message: 'Requester kind must be interactive or generated.',
      })
      return
    }

    const quantity = Number(req.body?.quantity)
    const outcome = await allocateExperimentReservation(
      capabilityHeader ?? '',
      quantity,
      requesterKind,
    )
    const inventory = await getEventInventory(DEMO_EVENT_ID)
    const identity = {
      processIdentity: processLifetimeIdentity,
      serviceIdentity,
    }

    if (outcome.status === 'rejected') {
      const status =
        outcome.reason === 'invalid_quantity'
          ? StatusCodes.BAD_REQUEST
          : StatusCodes.CONFLICT
      res.status(status).json({ outcome, event: inventory, ...identity })
      return
    }

    res.status(StatusCodes.CREATED).json({ outcome, event: inventory, ...identity })
  } catch (error) {
    if (error instanceof AdmissionError) {
      res.status(StatusCodes.FORBIDDEN).json({
        message: 'Experiment reservation request was refused.',
        outcomeKind: 'admission_refused',
        processIdentity: processLifetimeIdentity,
        serviceIdentity,
      })
      return
    }
    next(error)
  }
})

export default router
