import { DomainError } from './domain-error'

/** the game didn't send simulationVersion and configurationHash in auth */
export class BuildVersionRequiredError extends DomainError {
  readonly code = 'BUILD_VERSION_REQUIRED'

  constructor() {
    super('Send simulationVersion and configurationHash in auth to use matchmaking')
  }
}

export class AlreadyInQueueError extends DomainError {
  readonly code = 'ALREADY_IN_QUEUE'

  constructor() {
    super('You are already looking for a match')
  }
}

export class NotInQueueError extends DomainError {
  readonly code = 'NOT_IN_QUEUE'

  constructor() {
    super('You are not looking for a match')
  }
}

/** the player has no match waiting for an answer */
export class NoMatchToConfirmError extends DomainError {
  readonly code = 'NO_MATCH_TO_CONFIRM'

  constructor() {
    super('There is no match waiting for your answer')
  }
}

export class MatchAlreadyAcceptedError extends DomainError {
  readonly code = 'MATCH_ALREADY_ACCEPTED'

  constructor() {
    super('You already accepted this match')
  }
}
