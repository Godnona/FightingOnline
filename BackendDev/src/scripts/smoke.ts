// usage: npm run smoke -- https://api.example.com
// checks a deployed server end to end over http. it signs in with a seeded account
// (SMOKE_EMAIL / SMOKE_PASSWORD). the only data it creates is one fixed account per provider
// that is still on mock tokens (mock:smoke-test). DOCS_USERNAME / DOCS_PASSWORD are optional.

type Result = { name: string; ok: boolean; detail: string }

const baseUrl = (process.argv[2] ?? process.env.SMOKE_URL ?? '').replace(/\/$/, '')
const results: Result[] = []

async function call(path: string, init: RequestInit & { json?: unknown; timeoutMs?: number } = {}) {
  const { json, timeoutMs = 20_000, ...rest } = init
  const response = await fetch(`${baseUrl}${path}`, {
    ...rest,
    headers: {
      ...(json !== undefined && { 'content-type': 'application/json' }),
      ...(rest.headers as Record<string, string> | undefined),
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    signal: AbortSignal.timeout(timeoutMs),
  })
  const text = await response.text()
  let body: unknown = text
  try {
    body = JSON.parse(text)
  } catch {
    // not json, keep the text
  }
  return { status: response.status, headers: response.headers, body }
}

async function check(name: string, run: () => Promise<string>) {
  try {
    results.push({ name, ok: true, detail: await run() })
  } catch (error) {
    results.push({
      name,
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    })
  }
}

function expectStatus(actual: { status: number; body: unknown }, expected: number) {
  if (actual.status !== expected) {
    throw new Error(`expected ${expected}, got ${actual.status} ${JSON.stringify(actual.body)}`)
  }
}

const field = (body: unknown, ...path: string[]) =>
  path.reduce<unknown>(
    (value, key) =>
      typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>)[key]
        : undefined,
    body,
  )

async function main() {
  if (!baseUrl) throw new Error('usage: npm run smoke -- <base url>')
  const email = process.env.SMOKE_EMAIL
  const password = process.env.SMOKE_PASSWORD
  if (!email || !password) throw new Error('set SMOKE_EMAIL and SMOKE_PASSWORD (a seeded account)')

  process.stdout.write(`smoke test against ${baseUrl}\n\n`)

  await check('health', async () => {
    // a sleeping free instance can take about a minute to wake up
    const response = await call('/health', { timeoutMs: 90_000 })
    expectStatus(response, 200)
    if (!response.headers.get('x-request-id')) throw new Error('no x-request-id header')
    return 'up, x-request-id present'
  })

  await check('database', async () => {
    const response = await call('/health/ready', { timeoutMs: 30_000 })
    expectStatus(response, 200)
    return 'reachable'
  })

  let accessToken = ''
  let refreshToken = ''

  await check('email login', async () => {
    const response = await call('/auth/login', {
      method: 'POST',
      json: { email, password, deviceInfo: 'smoke test' },
    })
    expectStatus(response, 200)
    accessToken = String(field(response.body, 'session', 'accessToken'))
    refreshToken = String(field(response.body, 'session', 'refreshToken'))
    return `signed in as ${String(field(response.body, 'user', 'displayName'))}`
  })

  const signedIn = () => {
    if (!refreshToken) throw new Error('skipped, the sign-in above failed')
  }

  await check('profile', async () => {
    signedIn()
    const response = await call('/profile', { headers: { authorization: `Bearer ${accessToken}` } })
    expectStatus(response, 200)
    return `displayName ${String(field(response.body, 'displayName'))}`
  })

  await check('refresh rotation', async () => {
    signedIn()
    const response = await call('/auth/refresh', { method: 'POST', json: { refreshToken } })
    expectStatus(response, 200)
    refreshToken = String(field(response.body, 'session', 'refreshToken'))
    return 'new token pair'
  })

  await check('logout', async () => {
    signedIn()
    expectStatus(await call('/auth/logout', { method: 'POST', json: { refreshToken } }), 204)
    const after = await call('/auth/refresh', { method: 'POST', json: { refreshToken } })
    expectStatus(after, 401)
    return 'session ended, its refresh token is refused'
  })

  for (const provider of ['google', 'facebook', 'apple'] as const) {
    await check(`${provider} sign-in`, async () => {
      // a mock token is refused only when the real provider settings are in place
      const response = await call(`/auth/${provider}`, {
        method: 'POST',
        json: { token: 'not-a-real-token' },
      })
      expectStatus(response, 401)
      const mock = await call(`/auth/${provider}`, {
        method: 'POST',
        json: { token: 'mock:smoke-test' },
      })
      if (mock.status === 401) return 'real provider (mock tokens refused)'
      if (mock.status === 200) return 'MOCK mode (no real settings yet)'
      throw new Error(`unexpected ${mock.status} ${JSON.stringify(mock.body)}`)
    })
  }

  await check('api docs', async () => {
    const closed = await call('/docs/json')
    if (closed.status === 404) return 'disabled'
    if (closed.status === 200) return 'open without a password (expected only locally)'
    expectStatus(closed, 401)

    const user = process.env.DOCS_USERNAME
    const pass = process.env.DOCS_PASSWORD
    if (!user || !pass) return 'password protected (no DOCS_* set to open it)'

    const open = await call('/docs/json', {
      headers: { authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}` },
    })
    expectStatus(open, 200)
    return `password protected, ${Object.keys(field(open.body, 'paths') ?? {}).length} routes`
  })
}

try {
  await main()
} catch (error) {
  results.push({
    name: 'setup',
    ok: false,
    detail: error instanceof Error ? error.message : String(error),
  })
}

for (const { name, ok, detail } of results) {
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(18)} ${detail}\n`)
}
const failed = results.filter((result) => !result.ok).length
process.stdout.write(`\n${failed === 0 ? 'all checks passed' : `${failed} check(s) failed`}\n`)
process.exitCode = failed === 0 ? 0 : 1

export {}
