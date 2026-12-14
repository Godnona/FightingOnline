/** "call me back when this id is due", so use cases don't hold timers themselves */
export interface Deadlines {
  set(id: string, at: Date): void
  clear(id: string): void
}

/**
 * setTimeout per id, in this process. Due ids go to one handler, set once at start up. A lost
 * timer (restart) does no harm: the connections drop too, and that ends the invites anyway.
 */
export class TimerDeadlines implements Deadlines {
  private readonly timers = new Map<string, NodeJS.Timeout>()
  private handler: (id: string) => void = () => undefined

  onDue(handler: (id: string) => void) {
    this.handler = handler
  }

  set(id: string, at: Date) {
    this.clear(id)
    const timer = setTimeout(
      () => {
        this.timers.delete(id)
        this.handler(id)
      },
      Math.max(0, at.getTime() - Date.now()),
    )
    // a pending deadline never keeps the process (or a test run) alive
    timer.unref()
    this.timers.set(id, timer)
  }

  clear(id: string) {
    const timer = this.timers.get(id)
    if (timer) clearTimeout(timer)
    this.timers.delete(id)
  }
}
