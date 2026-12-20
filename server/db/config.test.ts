import { describe, expect, it } from 'vitest'
import {
  requireDatabaseUrl,
  requireTestDatabaseUrl,
} from './config.ts'

const demonstrationUrl = 'postgres://reserve:reserve@127.0.0.1:5432/reserve'
const testUrl = 'postgres://reserve:reserve@127.0.0.1:5432/reserve_test'

describe('database configuration guards', () => {
  it('requires DATABASE_URL', () => {
    expect(() => requireDatabaseUrl({})).toThrow('DATABASE_URL is required')
  })

  it('accepts an explicit test database URL', () => {
    expect(
      requireTestDatabaseUrl({
        DATABASE_URL: demonstrationUrl,
        TEST_DATABASE_URL: testUrl,
      }),
    ).toBe(testUrl)
  })

  it('refuses missing test database configuration', () => {
    expect(() =>
      requireTestDatabaseUrl({ DATABASE_URL: demonstrationUrl }),
    ).toThrow('TEST_DATABASE_URL is required')
  })

  it('refuses test configuration that targets the demonstration database', () => {
    expect(() =>
      requireTestDatabaseUrl({
        DATABASE_URL: demonstrationUrl,
        TEST_DATABASE_URL: demonstrationUrl,
      }),
    ).toThrow('TEST_DATABASE_URL must not equal DATABASE_URL')
  })

  it('refuses a differently written URL that still names the demonstration database', () => {
    expect(() =>
      requireTestDatabaseUrl({
        DATABASE_URL: demonstrationUrl,
        TEST_DATABASE_URL:
          'postgres://reserve:reserve@localhost:5432/reserve',
      }),
    ).toThrow(
      'TEST_DATABASE_URL must not target the demonstration database',
    )
  })
})
