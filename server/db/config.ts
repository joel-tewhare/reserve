export const DEMONSTRATION_DATABASE = 'reserve'
export const TEST_DATABASE = 'reserve_test'

export function requireDatabaseUrl(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const url = env.DATABASE_URL?.trim()
  if (!url) {
    throw new Error('DATABASE_URL is required')
  }
  return url
}

export function databaseName(connectionString: string): string {
  let parsed: URL
  try {
    parsed = new URL(connectionString)
  } catch {
    throw new Error('Database connection string is not a valid URL')
  }

  const name = decodeURIComponent(parsed.pathname.replace(/^\//, '')).trim()
  if (!name) {
    throw new Error('Database connection string must include a database name')
  }
  return name
}

export function requireTestDatabaseUrl(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const testUrl = env.TEST_DATABASE_URL?.trim()
  if (!testUrl) {
    throw new Error('TEST_DATABASE_URL is required')
  }

  const demoUrl = env.DATABASE_URL?.trim()
  if (demoUrl && testUrl === demoUrl) {
    throw new Error(
      'TEST_DATABASE_URL must not equal DATABASE_URL',
    )
  }

  const name = databaseName(testUrl)
  if (name === DEMONSTRATION_DATABASE) {
    throw new Error(
      'TEST_DATABASE_URL must not target the demonstration database',
    )
  }
  if (name !== TEST_DATABASE) {
    throw new Error(`TEST_DATABASE_URL must target ${TEST_DATABASE}`)
  }

  return testUrl
}
