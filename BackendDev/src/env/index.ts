import { z } from 'zod'

const logLevels = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const

export type LogLevel = (typeof logLevels)[number]

const commaSeparatedList = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  )

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined)

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3333),
    LOG_LEVEL: z.enum(logLevels).optional(),
    TRUST_PROXY: z.stringbool().default(false),
    CORS_ORIGINS: commaSeparatedList,
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

    JWT_SECRET: z.string().min(32, 'must be at least 32 characters long'),
    JWT_ISSUER: z.string().min(1).default('ripptopia-api'),
    JWT_AUDIENCE: z.string().min(1).default('ripptopia-client'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(15 * 60),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
    PASSWORD_RESET_CODE_TTL_MINUTES: z.coerce.number().int().positive().default(30),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    AUTH_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),

    MAIL_TRANSPORT: z.enum(['log', 'memory']).default('log'),
    MAIL_FROM: z.string().min(1).default('Ripptopia <no-reply@ripptopia.local>'),

    GOOGLE_CLIENT_IDS: commaSeparatedList,
    // google sign-in in the browser (pc): the web oauth client and our callback. all three or none
    GOOGLE_WEB_CLIENT_ID: optionalString,
    GOOGLE_WEB_CLIENT_SECRET: optionalString,
    GOOGLE_REDIRECT_URI: optionalString.pipe(z.url({ protocol: /^https$/ }).optional()),
    FACEBOOK_APP_ID: optionalString,
    FACEBOOK_APP_SECRET: optionalString,
    FACEBOOK_GRAPH_API_VERSION: z
      .string()
      .regex(/^v\d+\.\d+$/, 'must look like v24.0')
      .default('v24.0'),
    APPLE_CLIENT_IDS: commaSeparatedList,
    // sign in with apple on the web (android and pc). all five or none
    APPLE_TEAM_ID: optionalString,
    APPLE_SERVICES_ID: optionalString,
    APPLE_KEY_ID: optionalString,
    // the .p8 file contents; "\n" written as two characters also works (one-line env values)
    APPLE_PRIVATE_KEY: optionalString.transform((value) => value?.replaceAll('\\n', '\n')),
    APPLE_REDIRECT_URI: optionalString.pipe(z.url({ protocol: /^https$/ }).optional()),
    // facebook login in the browser (pc): our callback, as listed in "Valid OAuth Redirect URIs"
    FACEBOOK_REDIRECT_URI: optionalString.pipe(z.url({ protocol: /^https$/ }).optional()),
    // custom url schemes the game may return to after a browser sign-in (loopback is always allowed)
    SIGN_IN_RETURN_SCHEMES: commaSeparatedList.pipe(
      z.array(z.string().regex(/^[a-z][a-z0-9+.-]*$/, 'lowercase url schemes, like ripptopia')),
    ),
    SOCIAL_AUTH_MOCK: z.stringbool().default(false),

    // swagger ui on /docs. default: on outside production
    DOCS_ENABLED: z.stringbool().optional(),
    DOCS_USERNAME: optionalString,
    DOCS_PASSWORD: optionalString,

    // placeholder ids until the game sends the real list
    AVATAR_IDS: commaSeparatedList
      .pipe(z.array(z.string().regex(/^[\w-]{1,64}$/, 'avatar ids: letters, digits, _ and -')))
      .transform((ids) =>
        ids.length > 0
          ? ids
          : Array.from({ length: 8 }, (_, i) => `avatar_${String(i + 1).padStart(2, '0')}`),
      ),
  })
  .refine((env) => Boolean(env.FACEBOOK_APP_ID) === Boolean(env.FACEBOOK_APP_SECRET), {
    path: ['FACEBOOK_APP_SECRET'],
    message: 'FACEBOOK_APP_ID and FACEBOOK_APP_SECRET must be set together',
  })
  .refine(
    (env) => {
      const set = [
        env.APPLE_TEAM_ID,
        env.APPLE_SERVICES_ID,
        env.APPLE_KEY_ID,
        env.APPLE_PRIVATE_KEY,
        env.APPLE_REDIRECT_URI,
      ].filter(Boolean).length
      return set === 0 || set === 5
    },
    {
      path: ['APPLE_SERVICES_ID'],
      message:
        'APPLE_TEAM_ID, APPLE_SERVICES_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY and APPLE_REDIRECT_URI must be set together',
    },
  )
  .refine(
    (env) =>
      [0, 3].includes(
        [env.GOOGLE_WEB_CLIENT_ID, env.GOOGLE_WEB_CLIENT_SECRET, env.GOOGLE_REDIRECT_URI].filter(
          Boolean,
        ).length,
      ),
    {
      path: ['GOOGLE_REDIRECT_URI'],
      message:
        'GOOGLE_WEB_CLIENT_ID, GOOGLE_WEB_CLIENT_SECRET and GOOGLE_REDIRECT_URI must be set together',
    },
  )
  .refine((env) => Boolean(env.DOCS_USERNAME) === Boolean(env.DOCS_PASSWORD), {
    path: ['DOCS_PASSWORD'],
    message: 'DOCS_USERNAME and DOCS_PASSWORD must be set together',
  })
  // staging runs with NODE_ENV=production too, the docs there must sit behind a password
  .refine((env) => !(env.NODE_ENV === 'production' && env.DOCS_ENABLED && !env.DOCS_PASSWORD), {
    path: ['DOCS_PASSWORD'],
    message: 'DOCS_ENABLED in production needs DOCS_USERNAME and DOCS_PASSWORD',
  })

export type Env = Omit<z.infer<typeof envSchema>, 'LOG_LEVEL' | 'DOCS_ENABLED'> & {
  LOG_LEVEL: LogLevel
  DOCS_ENABLED: boolean
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source)

  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`)
  }

  const data = result.data

  return {
    ...data,
    LOG_LEVEL: data.LOG_LEVEL ?? (data.NODE_ENV === 'test' ? 'silent' : 'info'),
    DOCS_ENABLED: data.DOCS_ENABLED ?? data.NODE_ENV !== 'production',
  }
}

export const env = parseEnv(process.env)
