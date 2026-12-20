import { requireTestDatabaseUrl } from './config.ts'

process.env.DATABASE_URL = requireTestDatabaseUrl()
process.env.SERVICE_IDENTITY = 'test-api'
process.env.PORT = process.env.PORT?.trim() || '3000'
