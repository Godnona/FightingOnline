import { createHash, timingSafeEqual } from 'node:crypto'

import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  HookHandlerDoneFunction,
} from 'fastify'
import { jsonSchemaTransform, jsonSchemaTransformObject } from 'fastify-type-provider-zod'

import packageJson from '../../package.json' with { type: 'json' }

export type DocsAuth = { username: string; password: string }

export type DocsOptions = { auth?: DocsAuth }

const DESCRIPTION = `Backend API of the game.

- JSON over HTTPS. Logged-in routes need \`Authorization: Bearer <accessToken>\`.
- Errors always look like \`{ "code": "...", "message": "...", "details": {} }\`. Use \`code\` in the game logic.
- Every response has an \`x-request-id\` header. Send it when reporting a bug.

The integration guide (docs/integration-guide.md in the repository) explains the flows step by step.`

const sha256 = (value: string) => createHash('sha256').update(value).digest()

// hashing first gives equal lengths, so the comparison takes the same time for any input
const sameSecret = (a: string, b: string) => timingSafeEqual(sha256(a), sha256(b))

function basicAuthHook({ username, password }: DocsAuth) {
  return function docsAuth(
    request: FastifyRequest,
    reply: FastifyReply,
    done: HookHandlerDoneFunction,
  ) {
    const header = request.headers.authorization ?? ''
    const [scheme, encoded] = header.split(' ')
    const [user = '', ...rest] = Buffer.from(encoded ?? '', 'base64')
      .toString()
      .split(':')

    // both checks always run, so the time doesn't tell which one failed
    const userMatches = sameSecret(user, username)
    const passwordMatches = sameSecret(rest.join(':'), password)

    if (scheme?.toLowerCase() === 'basic' && userMatches && passwordMatches) {
      done()
      return
    }

    void reply
      .header('www-authenticate', 'Basic realm="api docs", charset="UTF-8"')
      .status(401)
      .send({ code: 'AUTHENTICATION_REQUIRED', message: 'Docs credentials required' })
  }
}

async function docs(app: FastifyInstance, options: DocsOptions) {
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: { title: 'Ripptopia API', version: packageJson.version, description: DESCRIPTION },
      tags: [
        { name: 'auth', description: 'Accounts, sessions and sign-in methods' },
        { name: 'profile', description: 'Display name, avatar and public profiles' },
        { name: 'social', description: 'Player search, friends and friend requests' },
        {
          name: 'lobby',
          description: 'Open rooms and players online (rooms themselves run on the WebSocket)',
        },
        { name: 'inventory', description: 'Catalog, items and serum kits' },
        { name: 'admin', description: 'Admin only' },
        { name: 'health', description: 'Uptime checks' },
      ],
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        },
      },
    },
    transform: jsonSchemaTransform,
    transformObject: jsonSchemaTransformObject,
  })

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: { docExpansion: 'list', persistAuthorization: true },
    // its own content security policy, helmet's default would block the ui scripts
    staticCSP: true,
    ...(options.auth && { uiHooks: { onRequest: basicAuthHook(options.auth) } }),
  })
}

/**
 * Register before the routes. skip-override (what fastify-plugin sets) keeps it on the
 * root scope, otherwise swagger wouldn't see the routes.
 */
export const docsPlugin = Object.assign(docs, { [Symbol.for('skip-override')]: true })
