import { DomainError } from './domain-error'

export class CannotInviteYourselfError extends DomainError {
  readonly code = 'CANNOT_INVITE_YOURSELF'

  constructor() {
    super('You cannot invite yourself')
  }
}

export class PlayerOfflineError extends DomainError {
  readonly code = 'PLAYER_OFFLINE'

  constructor() {
    super('This player is offline')
  }
}

export class PlayerBusyError extends DomainError {
  readonly code = 'PLAYER_BUSY'

  constructor(readonly playerId: string) {
    super('This player is already in a match or a selection', { playerId })
  }
}

export class InvitePendingError extends DomainError {
  readonly code = 'INVITE_ALREADY_PENDING'

  constructor() {
    super('You already have an invite waiting for an answer')
  }
}

export class InviteNotFoundError extends DomainError {
  readonly code = 'INVITE_NOT_FOUND'

  constructor() {
    super('This invite does not exist or is no longer open')
  }
}
