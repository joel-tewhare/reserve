import { restoreDemonstration } from '../server/db/restoration.ts'

async function main() {
  const result = await restoreDemonstration()
  if (result.status === 'restored') {
    console.log('Demonstration restored to idle known conditions.')
    return
  }

  console.error(result.reason)
  if (result.status === 'uncertain') {
    console.error(
      'Inspect PostgreSQL admission and demonstration records before resuming normal operation.',
    )
  }
  process.exit(1)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
