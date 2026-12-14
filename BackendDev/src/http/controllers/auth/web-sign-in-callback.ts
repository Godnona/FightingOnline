import type { FastifyReply } from 'fastify'

import type { CompleteWebSignInResult } from '@/use-cases/auth/web-sign-in/complete-web-sign-in'

const EXPIRED_PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign-in expired</title></head>
<body style="font-family: sans-serif; max-width: 32rem; margin: 4rem auto; padding: 0 1rem">
<h1>Sign-in expired</h1>
<p>This sign-in took too long or was already used. Go back to the game and try again.</p>
</body>
</html>`

/** shared ending of the provider callbacks */
export function sendWebSignInResult(reply: FastifyReply, result: CompleteWebSignInResult) {
  if (result.kind === 'invalid-state') {
    return reply.status(400).type('text/html; charset=utf-8').send(EXPIRED_PAGE)
  }
  // 303 so the browser follows with a GET, also after apple's POST
  return reply.redirect(result.url, 303)
}
