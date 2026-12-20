export type RequesterKind = 'interactive' | 'generated'

export type BookingPolicy = 'standard' | 'vip'

export type AllocationOutcome =
  | {
      status: 'allocated'
      reservationId: string
      eventId: string
      quantity: number
      requesterKind: RequesterKind
    }
  | {
      status: 'rejected'
      reason: 'insufficient_inventory' | 'invalid_quantity'
      eventId: string
      quantity: number
      requesterKind: RequesterKind
      available: number
    }

export type EventInventory = {
  id: string
  name: string
  capacity: number
  allocatedTickets: number
  availableTickets: number
  successfulReservationCount: number
}

export type ExperimentConfig = {
  userQuantity: number
  competingRequests: number
  concurrency: number
  bookingPolicy: BookingPolicy
}

type OutcomeIdentity = {
  processIdentity?: string
  serviceIdentity?: string
}

export type ExperimentRequestOutcome =
  | ({
      kind: RequesterKind
      status: 'allocated'
      reservationId: string
      quantity: number
    } & OutcomeIdentity)
  | ({
      kind: RequesterKind
      status: 'rejected'
      reason: 'insufficient_inventory' | 'invalid_quantity'
      quantity: number
      available: number
    } & OutcomeIdentity)
  | ({
      kind: RequesterKind
      status: 'error'
      quantity: number
      message: string
    } & OutcomeIdentity)
  | {
      kind: RequesterKind
      status: 'uncertain'
      quantity: number
      message: string
    }

export type PersonalOutcome = Extract<
  ExperimentRequestOutcome,
  { kind: 'interactive' }
>

export type Reconciliation = {
  capacity: number
  successfulReservationCount: number
  allocatedTicketQuantity: number
  remainingInventory: number
  expectedRemaining: number
  balances: boolean
  oversold: boolean
}
