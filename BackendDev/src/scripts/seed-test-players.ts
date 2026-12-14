// usage: npm run seed:test-players [-- --reset-passwords]
// creates the two staging accounts for the unity dev. safe to run again: existing accounts are kept.
// to seed staging, run it locally with DATABASE_URL pointing at the staging database.
import { randomBytes } from 'node:crypto'

import { env } from '@/env'
import { passwordHasher } from '@/lib/auth-services'
import { prisma } from '@/lib/prisma'
import {
  makeUserIdentitiesRepository,
  makeUsersRepository,
} from '@/use-cases/factories/make-repositories'

const PLAYERS = [
  { email: 'rx9.runner@ripptopia.com', displayName: 'Rx9_Runner' },
  { email: 'xandros.duelist@ripptopia.com', displayName: 'Xandros_Duelist' },
] as const

const write = (line: string) => process.stdout.write(`${line}\n`)

const newPassword = () => randomBytes(15).toString('base64url')

async function main() {
  const resetPasswords = process.argv.includes('--reset-passwords')
  const users = makeUsersRepository()
  const identities = makeUserIdentitiesRepository()

  write(`database: ${new URL(env.DATABASE_URL).host}`)
  const credentials: string[] = []

  for (const player of PLAYERS) {
    const existing = await identities.findByProvider('EMAIL', player.email)

    if (existing && !resetPasswords) {
      write(`kept    ${player.email} (password unchanged)`)
      continue
    }

    const password = newPassword()
    const passwordHash = await passwordHasher.hash(password)

    if (existing) {
      await identities.update(existing.id, { passwordHash })
      write(`reset   ${player.email}`)
    } else {
      const owner = await users.findByDisplayName(player.displayName)
      if (owner) throw new Error(`display name ${player.displayName} belongs to another account`)

      await users.create({
        displayName: player.displayName,
        identity: {
          provider: 'EMAIL',
          providerUserId: player.email,
          email: player.email,
          emailVerifiedAt: new Date(),
          passwordHash,
        },
      })
      write(`created ${player.email} (${player.displayName})`)
    }

    credentials.push(`${player.email}  ${password}`)
  }

  if (credentials.length > 0) {
    write('\nnew passwords, shown only now:')
    credentials.forEach((line) => write(`  ${line}`))
  }
}

try {
  await main()
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
