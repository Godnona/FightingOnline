import type { Env } from '@/env'
import { env } from '@/env'
import { logger } from '@/lib/logger'

import { HttpAppleWebClient } from './apple-web-client'
import { FacebookGraphVerifier, FacebookTokenVerifier } from './facebook-token-verifier'
import { FacebookWebSignIn } from './facebook-web-client'
import { GoogleWebSignIn } from './google-web-client'
import { MockTokenVerifier } from './mock-token-verifier'
import { OidcTokenVerifier, remoteKeys } from './oidc-token-verifier'
import type {
  SocialProvider,
  SocialTokenVerifier,
  SocialTokenVerifiers,
} from './social-token-verifier'
import {
  AppleWebSignIn,
  type WebSignInClient,
  type WebSignInSetup,
  type WebSignInSetups,
} from './web-sign-in'

type SocialAuthEnv = Pick<
  Env,
  | 'GOOGLE_CLIENT_IDS'
  | 'FACEBOOK_APP_ID'
  | 'FACEBOOK_APP_SECRET'
  | 'FACEBOOK_GRAPH_API_VERSION'
  | 'APPLE_CLIENT_IDS'
  | 'SOCIAL_AUTH_MOCK'
>

export type SocialAuthMode = 'real' | 'mock' | 'disabled'

function realVerifiers(config: SocialAuthEnv): SocialTokenVerifiers {
  const verifiers: SocialTokenVerifiers = {}

  if (config.GOOGLE_CLIENT_IDS.length > 0) {
    verifiers.GOOGLE = new OidcTokenVerifier({
      keys: remoteKeys('https://www.googleapis.com/oauth2/v3/certs'),
      issuers: ['https://accounts.google.com', 'accounts.google.com'],
      audiences: config.GOOGLE_CLIENT_IDS,
    })
  }

  if (config.FACEBOOK_APP_ID && config.FACEBOOK_APP_SECRET) {
    verifiers.FACEBOOK = new FacebookTokenVerifier(
      new OidcTokenVerifier({
        keys: remoteKeys('https://limited.facebook.com/.well-known/oauth/openid/jwks/'),
        issuers: ['https://www.facebook.com', 'https://limited.facebook.com'],
        audiences: [config.FACEBOOK_APP_ID],
        emailIsVerified: () => true,
      }),
      new FacebookGraphVerifier({
        appId: config.FACEBOOK_APP_ID,
        appSecret: config.FACEBOOK_APP_SECRET,
        apiVersion: config.FACEBOOK_GRAPH_API_VERSION,
      }),
    )
  }

  if (config.APPLE_CLIENT_IDS.length > 0) {
    verifiers.APPLE = new OidcTokenVerifier({
      keys: remoteKeys('https://appleid.apple.com/auth/keys'),
      issuers: ['https://appleid.apple.com'],
      audiences: config.APPLE_CLIENT_IDS,
    })
  }

  return verifiers
}

/** real verifier when the provider is configured, otherwise the mock if SOCIAL_AUTH_MOCK is on */
export function buildSocialTokenVerifiers(config: SocialAuthEnv) {
  const real = realVerifiers(config)
  const verifiers: SocialTokenVerifiers = {}
  const modes = {} as Record<SocialProvider, SocialAuthMode>

  for (const provider of ['GOOGLE', 'FACEBOOK', 'APPLE'] as const) {
    let verifier: SocialTokenVerifier | undefined = real[provider]
    modes[provider] = verifier ? 'real' : 'disabled'

    if (!verifier && config.SOCIAL_AUTH_MOCK) {
      verifier = new MockTokenVerifier()
      modes[provider] = 'mock'
    }
    if (verifier) verifiers[provider] = verifier
  }

  return { verifiers, modes }
}

type WebSignInEnv = Pick<
  Env,
  | 'GOOGLE_WEB_CLIENT_ID'
  | 'GOOGLE_WEB_CLIENT_SECRET'
  | 'GOOGLE_REDIRECT_URI'
  | 'APPLE_TEAM_ID'
  | 'APPLE_SERVICES_ID'
  | 'APPLE_KEY_ID'
  | 'APPLE_PRIVATE_KEY'
  | 'APPLE_REDIRECT_URI'
  | 'FACEBOOK_APP_ID'
  | 'FACEBOOK_APP_SECRET'
  | 'FACEBOOK_GRAPH_API_VERSION'
  | 'FACEBOOK_REDIRECT_URI'
  | 'SOCIAL_AUTH_MOCK'
>

function googleWebSignIn(config: WebSignInEnv): WebSignInClient | null {
  const { GOOGLE_WEB_CLIENT_ID, GOOGLE_WEB_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = config
  if (!GOOGLE_WEB_CLIENT_ID || !GOOGLE_WEB_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) return null

  return new GoogleWebSignIn(
    {
      clientId: GOOGLE_WEB_CLIENT_ID,
      clientSecret: GOOGLE_WEB_CLIENT_SECRET,
      redirectUri: GOOGLE_REDIRECT_URI,
    },
    new OidcTokenVerifier({
      keys: remoteKeys('https://www.googleapis.com/oauth2/v3/certs'),
      issuers: ['https://accounts.google.com', 'accounts.google.com'],
      audiences: [GOOGLE_WEB_CLIENT_ID],
    }),
  )
}

function appleWebSignIn(config: WebSignInEnv): WebSignInClient | null {
  const { APPLE_TEAM_ID, APPLE_SERVICES_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY, APPLE_REDIRECT_URI } =
    config
  if (!APPLE_TEAM_ID || !APPLE_SERVICES_ID || !APPLE_KEY_ID) return null
  if (!APPLE_PRIVATE_KEY || !APPLE_REDIRECT_URI) return null

  return new AppleWebSignIn(
    new HttpAppleWebClient({
      teamId: APPLE_TEAM_ID,
      servicesId: APPLE_SERVICES_ID,
      keyId: APPLE_KEY_ID,
      privateKey: APPLE_PRIVATE_KEY,
      redirectUri: APPLE_REDIRECT_URI,
    }),
    // web tokens are issued to the services id, not to the ios bundle id
    new OidcTokenVerifier({
      keys: remoteKeys('https://appleid.apple.com/auth/keys'),
      issuers: ['https://appleid.apple.com'],
      audiences: [APPLE_SERVICES_ID],
    }),
  )
}

function facebookWebSignIn(config: WebSignInEnv): WebSignInClient | null {
  const { FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, FACEBOOK_REDIRECT_URI } = config
  if (!FACEBOOK_APP_ID || !FACEBOOK_APP_SECRET || !FACEBOOK_REDIRECT_URI) return null

  const graph = {
    appId: FACEBOOK_APP_ID,
    appSecret: FACEBOOK_APP_SECRET,
    apiVersion: config.FACEBOOK_GRAPH_API_VERSION,
  }
  return new FacebookWebSignIn(
    { ...graph, redirectUri: FACEBOOK_REDIRECT_URI },
    new FacebookGraphVerifier(graph),
  )
}

/** browser sign-in (android and pc): real with the provider settings, else mock or off */
export function buildWebSignInSetups(config: WebSignInEnv): WebSignInSetups {
  const setup = (client: WebSignInClient | null): WebSignInSetup => {
    if (client) return { mode: 'real', client }
    return config.SOCIAL_AUTH_MOCK ? { mode: 'mock' } : { mode: 'disabled' }
  }
  return {
    GOOGLE: setup(googleWebSignIn(config)),
    FACEBOOK: setup(facebookWebSignIn(config)),
    APPLE: setup(appleWebSignIn(config)),
  }
}

const built = buildSocialTokenVerifiers(env)
export const webSignInSetups = buildWebSignInSetups(env)

const webModes = {
  GOOGLE: webSignInSetups.GOOGLE.mode,
  FACEBOOK: webSignInSetups.FACEBOOK.mode,
  APPLE: webSignInSetups.APPLE.mode,
}
if (Object.values(built.modes).includes('mock') || Object.values(webModes).includes('mock')) {
  logger.warn(
    { socialAuth: built.modes, webSignIn: webModes },
    'social login uses mock tokens for some providers',
  )
}

export const socialTokenVerifiers: SocialTokenVerifiers = built.verifiers

export type { SocialProvider, SocialTokenVerifiers } from './social-token-verifier'
export type { WebSignInProvider, WebSignInSetup, WebSignInSetups } from './web-sign-in'
