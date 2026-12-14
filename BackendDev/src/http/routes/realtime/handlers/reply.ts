import type { MessageContext } from '@/services/realtime/message-router'

/** every game action is answered with `<type>.ok` and the same id; events go out separately */
export const reply = ({ connection, messageId }: MessageContext, type: string, payload?: unknown) =>
  connection.send({
    type: `${type}.ok`,
    ...(messageId && { id: messageId }),
    ...(payload !== undefined && { payload }),
  })
