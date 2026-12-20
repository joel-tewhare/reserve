import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export function generateCapability(): string {
  return randomBytes(32).toString('base64url')
}

export function hashCapability(capability: string): string {
  return createHash('sha256').update(capability).digest('hex')
}

export function capabilityMatches(
  presented: string | undefined,
  storedHash: string | null,
): boolean {
  if (!presented || !storedHash) {
    return false
  }
  const presentedHash = hashCapability(presented)
  const left = Buffer.from(presentedHash, 'hex')
  const right = Buffer.from(storedHash, 'hex')
  if (left.length !== right.length) {
    return false
  }
  return timingSafeEqual(left, right)
}
