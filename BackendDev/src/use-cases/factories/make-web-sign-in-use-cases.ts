import { env } from '@/env'
import { webSignInSetups } from '@/lib/oauth'
import { SealedTokens } from '@/lib/sealed-token'
import { CompleteWebSignInUseCase } from '@/use-cases/auth/web-sign-in/complete-web-sign-in'
import { ExchangeWebSignInCodeUseCase } from '@/use-cases/auth/web-sign-in/exchange-web-sign-in-code'
import { StartWebSignInUseCase } from '@/use-cases/auth/web-sign-in/start-web-sign-in'

import { makeAuthenticateWithSocialUseCase } from './make-authenticate-with-social-use-case'

const stateTokens = new SealedTokens(env.JWT_SECRET, 'web-sign-in-state')
const signInCodes = new SealedTokens(env.JWT_SECRET, 'web-sign-in-code')

export function makeStartWebSignInUseCase() {
  return new StartWebSignInUseCase(
    webSignInSetups,
    stateTokens,
    signInCodes,
    env.SIGN_IN_RETURN_SCHEMES,
  )
}

export function makeCompleteWebSignInUseCase() {
  return new CompleteWebSignInUseCase(webSignInSetups, stateTokens, signInCodes)
}

export function makeExchangeWebSignInCodeUseCase() {
  return new ExchangeWebSignInCodeUseCase(signInCodes, makeAuthenticateWithSocialUseCase())
}
