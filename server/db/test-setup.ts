import { requireTestDatabaseUrl } from './config.ts'

process.env.DATABASE_URL = requireTestDatabaseUrl()
