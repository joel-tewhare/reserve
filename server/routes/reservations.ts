import { Router } from 'express'
import { StatusCodes } from 'http-status-codes'
import { DEMO_EVENT_ID } from '../db/demo-event.ts'
import { AdmissionError } from '../db/admission.ts'
import { allocateDirectReservation } from '../domain/coordinated-allocation.ts'
import { getEventInventory } from '../domain/inventory.ts'
import {
  processLifetimeIdentity,
  serviceIdentity,
} from '../runtime/identity.ts'

const router = Router()

router.post('/', async (req, res, next) => {
  try {
    const quantity = Number(req.body?.quantity)
    const eventId =
      typeof req.body?.eventId === 'string' ? req.body.eventId : DEMO_EVENT_ID

    const outcome = await allocateDirectReservation(eventId, quantity)
    const inventory = await getEventInventory(eventId)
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
      res.status(StatusCodes.CONFLICT).json({
        message: error.message,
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
