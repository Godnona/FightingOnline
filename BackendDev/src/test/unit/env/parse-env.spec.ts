import { describe, expect, it } from 'vitest'

import { parseEnv } from '@/env'

const required = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/app',
  JWT_SECRET: 'a-secret-that-is-long-enough-for-hs256-signing',
}

describe('parseEnv', () => {
  it('applies defaults when optional variables are missing', () => {
    const env = parseEnv(required)

    expect(env).toMatchObject({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: 3333,
      LOG_LEVEL: 'info',
      TRUST_PROXY: false,
      CORS_ORIGINS: [],
    })
  })

  it('silences logs in tests', () => {
    expect(parseEnv({ ...required, NODE_ENV: 'test' }).LOG_LEVEL).toBe('silent')
    expect(parseEnv({ ...required, NODE_ENV: 'test', LOG_LEVEL: 'debug' }).LOG_LEVEL).toBe('debug')
  })

  it('coerces numbers, booleans and lists', () => {
    const env = parseEnv({
      ...required,
      PORT: '8080',
      TRUST_PROXY: 'true',
      CORS_ORIGINS: 'http://a.com, http://b.com ,',
    })

    expect(env.PORT).toBe(8080)
    expect(env.TRUST_PROXY).toBe(true)
    expect(env.CORS_ORIGINS).toEqual(['http://a.com', 'http://b.com'])
  })

  it('requires a PostgreSQL DATABASE_URL', () => {
    expect(() => parseEnv({ JWT_SECRET: required.JWT_SECRET })).toThrow(/DATABASE_URL/)
    expect(() =>
      parseEnv({ ...required, DATABASE_URL: 'mysql://user:pass@localhost/app' }),
    ).toThrow(/DATABASE_URL/)
    expect(
      parseEnv({ ...required, DATABASE_URL: 'postgres://user:pass@localhost/app' }).DATABASE_URL,
    ).toBe('postgres://user:pass@localhost/app')
  })

  it('sizes the database pool', () => {
    expect(parseEnv(required).DATABASE_POOL_MAX).toBe(10)
    expect(parseEnv({ ...required, DATABASE_POOL_MAX: '4' }).DATABASE_POOL_MAX).toBe(4)
    expect(() => parseEnv({ ...required, DATABASE_POOL_MAX: '0' })).toThrow(/DATABASE_POOL_MAX/)
  })

  it('requires a JWT secret of at least 32 characters', () => {
    expect(() => parseEnv({ DATABASE_URL: required.DATABASE_URL })).toThrow(/JWT_SECRET/)
    expect(() => parseEnv({ ...required, JWT_SECRET: 'too-short' })).toThrow(/JWT_SECRET/)
  })

  it('applies auth defaults', () => {
    expect(parseEnv(required)).toMatchObject({
      ACCESS_TOKEN_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_DAYS: 30,
      PASSWORD_RESET_CODE_TTL_MINUTES: 30,
      MAIL_TRANSPORT: 'log',
    })
  })

  it('reads the social login settings', () => {
    const defaults = parseEnv(required)
    expect(defaults).toMatchObject({
      GOOGLE_CLIENT_IDS: [],
      APPLE_CLIENT_IDS: [],
      FACEBOOK_GRAPH_API_VERSION: 'v24.0',
      SOCIAL_AUTH_MOCK: false,
    })
    expect(defaults.FACEBOOK_APP_ID).toBeUndefined()

    const env = parseEnv({
      ...required,
      GOOGLE_CLIENT_IDS: 'android-id, ios-id',
      FACEBOOK_APP_ID: '123',
      FACEBOOK_APP_SECRET: 'secret',
      SOCIAL_AUTH_MOCK: 'true',
    })
    expect(env.GOOGLE_CLIENT_IDS).toEqual(['android-id', 'ios-id'])
    expect(env.FACEBOOK_APP_ID).toBe('123')
    expect(env.SOCIAL_AUTH_MOCK).toBe(true)
  })

  it('reads the avatar ids, with placeholders when empty', () => {
    expect(parseEnv(required).AVATAR_IDS).toEqual([
      'avatar_01',
      'avatar_02',
      'avatar_03',
      'avatar_04',
      'avatar_05',
      'avatar_06',
      'avatar_07',
      'avatar_08',
    ])
    expect(parseEnv({ ...required, AVATAR_IDS: 'rx9_face, xandros_face' }).AVATAR_IDS).toEqual([
      'rx9_face',
      'xandros_face',
    ])
    expect(() => parseEnv({ ...required, AVATAR_IDS: 'bad id' })).toThrow(/AVATAR_IDS/)
  })

  it('turns the docs on outside production only, unless told otherwise', () => {
    expect(parseEnv(required).DOCS_ENABLED).toBe(true)
    expect(parseEnv({ ...required, NODE_ENV: 'production' }).DOCS_ENABLED).toBe(false)
    expect(parseEnv({ ...required, DOCS_ENABLED: 'false' }).DOCS_ENABLED).toBe(false)
  })

  it('requires docs credentials when the docs are on in production', () => {
    const production = { ...required, NODE_ENV: 'production', DOCS_ENABLED: 'true' }

    expect(() => parseEnv(production)).toThrow(/DOCS_PASSWORD/)
    expect(() => parseEnv({ ...production, DOCS_USERNAME: 'unity' })).toThrow(/DOCS_PASSWORD/)
    expect(
      parseEnv({ ...production, DOCS_USERNAME: 'unity', DOCS_PASSWORD: 'secret' }).DOCS_ENABLED,
    ).toBe(true)
  })

  it('reads the apple web sign-in settings, all or none', () => {
    const apple = {
      APPLE_TEAM_ID: 'TEAM123456',
      APPLE_SERVICES_ID: 'com.ripptopia.game.signin',
      APPLE_KEY_ID: 'KEY1234567',
      APPLE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----',
      APPLE_REDIRECT_URI: 'https://api-staging.ripptopia.com/auth/apple/callback',
    }

    const env = parseEnv({ ...required, ...apple, SIGN_IN_RETURN_SCHEMES: 'ripptopia' })
    expect(env.APPLE_PRIVATE_KEY).toBe(
      '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
    )
    expect(env.SIGN_IN_RETURN_SCHEMES).toEqual(['ripptopia'])

    expect(parseEnv({ ...required, APPLE_REDIRECT_URI: '' }).APPLE_REDIRECT_URI).toBeUndefined()
    expect(() => parseEnv({ ...required, APPLE_TEAM_ID: 'TEAM123456' })).toThrow(
      /APPLE_SERVICES_ID/,
    )
    expect(() =>
      parseEnv({ ...required, ...apple, APPLE_REDIRECT_URI: 'http://insecure.example.com/cb' }),
    ).toThrow(/APPLE_REDIRECT_URI/)
    expect(() => parseEnv({ ...required, SIGN_IN_RETURN_SCHEMES: 'Bad Scheme' })).toThrow(
      /SIGN_IN_RETURN_SCHEMES/,
    )
  })

  it('reads the google browser sign-in settings, all three or none', () => {
    const google = {
      GOOGLE_WEB_CLIENT_ID: 'web-client.apps.googleusercontent.com',
      GOOGLE_WEB_CLIENT_SECRET: 'secret',
      GOOGLE_REDIRECT_URI: 'https://api-staging.ripptopia.com/auth/google/callback',
    }
    expect(parseEnv({ ...required, ...google }).GOOGLE_WEB_CLIENT_ID).toBe(
      google.GOOGLE_WEB_CLIENT_ID,
    )
    expect(() => parseEnv({ ...required, GOOGLE_WEB_CLIENT_ID: 'x' })).toThrow(
      /GOOGLE_REDIRECT_URI/,
    )
    expect(() =>
      parseEnv({ ...required, ...google, GOOGLE_REDIRECT_URI: 'http://insecure.example.com/cb' }),
    ).toThrow(/GOOGLE_REDIRECT_URI/)
  })

  it('reads the facebook browser sign-in callback, https only', () => {
    expect(parseEnv(required).FACEBOOK_REDIRECT_URI).toBeUndefined()
    expect(
      parseEnv({
        ...required,
        FACEBOOK_REDIRECT_URI: 'https://api-staging.ripptopia.com/auth/facebook/callback',
      }).FACEBOOK_REDIRECT_URI,
    ).toBe('https://api-staging.ripptopia.com/auth/facebook/callback')
    expect(() =>
      parseEnv({ ...required, FACEBOOK_REDIRECT_URI: 'http://insecure.example.com/cb' }),
    ).toThrow(/FACEBOOK_REDIRECT_URI/)
  })

  it('requires the facebook app id and secret together', () => {
    expect(() => parseEnv({ ...required, FACEBOOK_APP_ID: '123' })).toThrow(/FACEBOOK_APP_SECRET/)
    expect(() => parseEnv({ ...required, FACEBOOK_APP_SECRET: 'secret' })).toThrow(
      /FACEBOOK_APP_SECRET/,
    )
    expect(
      parseEnv({ ...required, FACEBOOK_APP_ID: '', FACEBOOK_APP_SECRET: '' }).FACEBOOK_APP_ID,
    ).toBeUndefined()
  })

  it('reports all invalid variables', () => {
    expect(() =>
      parseEnv({ ...required, PORT: 'abc', NODE_ENV: 'staging', TRUST_PROXY: 'maybe' }),
    ).toThrow(/PORT[\s\S]*NODE_ENV|NODE_ENV[\s\S]*PORT/)
  })
})
