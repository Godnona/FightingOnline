import { z } from 'zod'

import { DISPLAY_NAME_PATTERN } from '@/utils/display-name'
import { isCommonPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@/utils/password-policy'
import { RESET_CODE_LENGTH } from '@/utils/secure-token'

// .meta() only feeds the openapi docs, validation is unchanged

export const emailSchema = z
  .string()
  .trim()
  .max(254)
  .pipe(z.email('Invalid email address'))
  .meta({ format: 'email', description: 'Not case sensitive', examples: ['player@example.com'] })

export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must have at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Password must have at most ${PASSWORD_MAX_LENGTH} characters`)
  .refine((password) => !isCommonPassword(password), 'This password is too common')
  .meta({
    description: `${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters, very common passwords are rejected`,
    examples: ['a-good-password'],
  })

export const currentPasswordSchema = z
  .string()
  .min(1)
  .max(PASSWORD_MAX_LENGTH)
  .meta({ examples: ['a-good-password'] })

export const displayNameSchema = z
  .string()
  .trim()
  .regex(
    DISPLAY_NAME_PATTERN,
    'Display name must have 3 to 16 characters: letters, digits and underscore only',
  )
  .meta({
    description: '3 to 16 letters, digits or `_`, unique (not case sensitive)',
    examples: ['Player_One'],
  })

export const deviceInfoSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .meta({
    description: 'Free text saved with the session. Defaults to the User-Agent',
    examples: ['Android 14 / Pixel 8'],
  })
  .optional()

export const opaqueTokenSchema = z.string().min(1).max(512)

export const refreshTokenSchema = opaqueTokenSchema.meta({
  description: 'The refresh token from the last sign-in or refresh',
})

// players may type "123 456" or "123-456"
// the meta sits on the input string: the docs show the input side of the transform
export const resetCodeSchema = z
  .string()
  .max(20)
  .meta({
    description: 'The 6 digit code from the reset email. Spaces and dashes are ignored',
    examples: ['123456'],
  })
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(new RegExp(`^\\d{${RESET_CODE_LENGTH}}$`), 'The code has 6 digits'))

export const userResponseSchema = z.object({
  id: z.uuid().meta({ description: 'The player id used everywhere else (game server included)' }),
  displayName: z.string().meta({ examples: ['Player482913'] }),
  avatar: z
    .string()
    .nullable()
    .meta({ examples: ['avatar_03'] }),
  role: z.enum(['PLAYER', 'ADMIN']),
})

export const sessionResponseSchema = z.object({
  tokenType: z.literal('Bearer'),
  accessToken: z.string().meta({ description: 'JWT, send it as `Authorization: Bearer ...`' }),
  accessTokenExpiresAt: z.iso.datetime().meta({ description: '15 minutes after it was issued' }),
  refreshToken: z.string().meta({ description: 'Works once. Always save the new one' }),
  refreshTokenExpiresAt: z.iso.datetime().meta({ description: '30 days, renewed on each refresh' }),
})

export const authResponseSchema = z
  .object({
    user: userResponseSchema,
    session: sessionResponseSchema,
  })
  .meta({ description: 'Signed in' })

export const providerTokenSchema = z
  .string()
  .trim()
  .min(1)
  .max(8192)
  .meta({
    description:
      'Google: the ID token. Facebook: the access token, or the Limited Login token on iOS. Apple: the identityToken. While a provider is not configured on the server, test tokens `mock:<id>` or `mock:<id>:<email>` work',
    examples: ['mock:tester1:tester1@example.com'],
  })

export const socialAuthResponseSchema = authResponseSchema
  .extend({
    isNewUser: z
      .boolean()
      .meta({ description: 'true on the first sign-in, when the account is created' }),
  })
  .meta({ description: 'Signed in' })

export const socialProviderParamSchema = z.enum(['google', 'facebook', 'apple'])

export const identityProviderParamSchema = z.enum(['email', 'google', 'facebook', 'apple'])

const namePartSchema = z.string().trim().max(100).nullable().optional()

export const providerNameSchema = z
  .object({
    givenName: namePartSchema.meta({ examples: ['Ana'] }),
    familyName: namePartSchema.meta({ examples: ['Souza'] }),
  })
  .meta({
    description:
      'Apple only. Apple gives the name to the app on the very first authorization only (ASAuthorizationAppleIDCredential.fullName), so send it then. A name already saved is never replaced',
  })

export const identityResponseSchema = z.object({
  provider: z.enum(['EMAIL', 'GOOGLE', 'FACEBOOK', 'APPLE', 'STEAM', 'GAMECENTER', 'PLAYGAMES']),
  email: z.string().nullable(),
  isPrivateEmail: z.boolean().meta({
    description: "true when the email is Apple's private relay (the player chose Hide My Email)",
  }),
  givenName: z.string().nullable(),
  familyName: z.string().nullable(),
  linkedAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
})
