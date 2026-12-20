import { randomUUID } from 'node:crypto'

export function requireServiceIdentity(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const value = env.SERVICE_IDENTITY?.trim()
  if (!value) {
    throw new Error('SERVICE_IDENTITY is required')
  }
  return value
}

export const serviceIdentity = requireServiceIdentity()
export const processLifetimeIdentity = `${serviceIdentity}:${randomUUID()}`
