import type { JoinQueueResult, MatchmakingQueue, QueueTicket } from '../matchmaking-queue'

const sameBuild = (a: QueueTicket, b: QueueTicket) =>
  a.build.simulationVersion === b.build.simulationVersion &&
  a.build.configurationHash === b.build.configurationHash

/** runs synchronously inside, so each method is atomic in this process */
export class InMemoryMatchmakingQueue implements MatchmakingQueue {
  /** in join order: the first one has waited longest */
  private tickets: QueueTicket[] = []

  join(ticket: QueueTicket) {
    let result: JoinQueueResult
    if (this.tickets.some((item) => item.userId === ticket.userId)) {
      result = { status: 'already_queued' }
    } else {
      const opponent = this.tickets.find(
        (item) => item.mode === ticket.mode && sameBuild(item, ticket),
      )
      if (opponent) {
        this.tickets = this.tickets.filter((item) => item !== opponent)
        result = { status: 'matched', ticket: { ...ticket }, opponent: { ...opponent } }
      } else {
        // by joinedAt: a player put back after a declined match keeps their place
        const at = this.tickets.findIndex((item) => item.joinedAt > ticket.joinedAt)
        this.tickets.splice(at === -1 ? this.tickets.length : at, 0, { ...ticket })
        result = { status: 'queued', ticket: { ...ticket } }
      }
    }
    return Promise.resolve(result)
  }

  leave(userId: string) {
    const before = this.tickets.length
    this.tickets = this.tickets.filter((item) => item.userId !== userId)
    return Promise.resolve(this.tickets.length !== before)
  }

  find(userId: string) {
    const ticket = this.tickets.find((item) => item.userId === userId)
    return Promise.resolve(ticket ? { ...ticket } : null)
  }
}
