import { Router } from 'express'
import { StatusCodes } from 'http-status-codes'
import { AdmissionError } from '../db/admission.ts'
import {
  EXPERIMENT_LIMITS,
  ExperimentIncompleteError,
  parseBookingPolicy,
  runConcurrentReservationExperiment,
  validateExperimentConfig,
} from '../domain/experiments.ts'
import type { ExperimentConfig } from '../domain/types.ts'

const router = Router()

router.get('/limits', (_req, res) => {
  res.json({ limits: EXPERIMENT_LIMITS })
})

router.post('/runs', async (req, res, next) => {
  try {
    const bookingPolicy = parseBookingPolicy(req.body?.bookingPolicy)
    if (bookingPolicy === null) {
      res.status(StatusCodes.BAD_REQUEST).json({
        message: 'Booking policy must be standard or vip.',
      })
      return
    }

    const config: ExperimentConfig = {
      userQuantity: Number(req.body?.userQuantity),
      competingRequests: Number(req.body?.competingRequests),
      concurrency: Number(req.body?.concurrency),
      bookingPolicy,
    }

    const validationError = validateExperimentConfig(config)
    if (validationError) {
      res.status(StatusCodes.BAD_REQUEST).json({ message: validationError })
      return
    }

    const result = await runConcurrentReservationExperiment(config, {
      reset: req.body?.reset !== false,
    })

    res.status(StatusCodes.CREATED).json(result)
  } catch (error) {
    if (error instanceof AdmissionError) {
      res.status(StatusCodes.CONFLICT).json({
        message:
          'A new experiment cannot start while demonstration admission is not idle.',
        outcomeKind: 'admission_refused',
      })
      return
    }
    if (error instanceof ExperimentIncompleteError) {
      res.status(StatusCodes.SERVICE_UNAVAILABLE).json({
        message: error.message,
        outcomeKind: 'uncertain',
        admissionState: error.admissionState,
        personalOutcome: error.personalOutcome,
      })
      return
    }
    next(error)
  }
})

export default router
