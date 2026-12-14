// usage: npm run docs:openapi (writes docs/openapi.json, the ci fails when it is outdated)
import { writeFile } from 'node:fs/promises'

import { buildApp } from '@/app'

const OUTPUT = 'docs/openapi.json'

const app = buildApp({ docs: {} })

try {
  await app.ready()
  await writeFile(OUTPUT, `${JSON.stringify(app.swagger(), null, 2)}\n`)
  process.stdout.write(`wrote ${OUTPUT}\n`)
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`)
  process.exitCode = 1
} finally {
  await app.close()
}
