import type { FastifyInstance } from 'fastify'

import { WEB_SIGN_IN_PROVIDERS } from '@/lib/oauth/web-sign-in'

import { appleCallback } from './apple-callback'
import { forgotPassword } from './forgot-password'
import { linkIdentity } from './link-identity'
import { listIdentities } from './list-identities'
import { login } from './login'
import { logout } from './logout'
import { logoutAll } from './logout-all'
import { refresh } from './refresh'
import { register } from './register'
import { resetPassword } from './reset-password'
import { socialLogin } from './social-login'
import { unlinkIdentity } from './unlink-identity'
import { webSignInQueryCallback } from './web-sign-in-query-callback'
import { webSignInStart } from './web-sign-in-start'
import { webSignInToken } from './web-sign-in-token'

export async function authRoutes(app: FastifyInstance) {
  await app.register(register)
  await app.register(login)
  await app.register(socialLogin)
  // browser sign-in where the game has no sdk: google and facebook on pc, apple on android and pc
  for (const provider of WEB_SIGN_IN_PROVIDERS) {
    await app.register(webSignInStart(provider))
    await app.register(webSignInToken(provider))
  }
  await app.register(appleCallback)
  await app.register(webSignInQueryCallback('GOOGLE'))
  await app.register(webSignInQueryCallback('FACEBOOK'))
  await app.register(refresh)
  await app.register(logout)
  await app.register(logoutAll)
  await app.register(forgotPassword)
  await app.register(resetPassword)
  await app.register(listIdentities)
  await app.register(linkIdentity)
  await app.register(unlinkIdentity)
}
