import type { z } from 'zod'

import type { RealtimeConnection } from './connection-registry'

export type MessageContext = {
  connection: RealtimeConnection
  userId: string
  /** the id the game sent, to put on the answer */
  messageId?: string
}

export type MessageHandler<Schema extends z.ZodType> = {
  payload: Schema
  handle(context: MessageContext, payload: z.output<Schema>): Promise<void> | void
}

export type DispatchResult =
  | { status: 'handled' }
  | { status: 'unknown_type' }
  | { status: 'invalid_payload'; issues: { path: string; message: string }[] }

/** one handler per message type, each with its own payload schema */
export class MessageRouter {
  private readonly handlers = new Map<string, MessageHandler<z.ZodType>>()

  on<Schema extends z.ZodType>(type: string, handler: MessageHandler<Schema>) {
    if (this.handlers.has(type)) throw new Error(`message type ${type} already has a handler`)
    this.handlers.set(type, handler)
    return this
  }

  has(type: string) {
    return this.handlers.has(type)
  }

  /** handler errors are not caught here: the gateway turns them into error messages */
  async dispatch(context: MessageContext, type: string, payload: unknown): Promise<DispatchResult> {
    const handler = this.handlers.get(type)
    if (!handler) return { status: 'unknown_type' }

    const parsed = handler.payload.safeParse(payload ?? {})
    if (!parsed.success) {
      return {
        status: 'invalid_payload',
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      }
    }

    await handler.handle(context, parsed.data)
    return { status: 'handled' }
  }
}
