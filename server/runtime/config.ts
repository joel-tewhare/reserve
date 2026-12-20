export const EXPERIMENT_CAPABILITY_HEADER = 'x-reserve-experiment-capability'

export function requireReservationHttpBase(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const value = env.RESERVATION_HTTP_BASE?.trim()
  if (!value) {
    throw new Error('RESERVATION_HTTP_BASE is required')
  }
  return value.replace(/\/$/, '')
}
