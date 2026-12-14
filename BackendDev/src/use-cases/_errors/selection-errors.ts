import { DomainError } from './domain-error'

/** the room is not in the selection phase (the host hasn't started it, or it's over) */
export class SelectionNotOpenError extends DomainError {
  readonly code = 'SELECTION_NOT_OPEN'

  constructor() {
    super('Character and serums can only be picked during the selection')
  }
}

export class SelectionConfirmedError extends DomainError {
  readonly code = 'SELECTION_ALREADY_CONFIRMED'

  constructor() {
    super('Your selection is confirmed and can no longer change')
  }
}

export class SelectionIncompleteError extends DomainError {
  readonly code = 'SELECTION_INCOMPLETE'

  constructor() {
    super('Pick a character before confirming')
  }
}

export class UnknownCharacterError extends DomainError {
  readonly code = 'UNKNOWN_CHARACTER'

  constructor(characterId: string) {
    super('There is no character with this id', { characterId })
  }
}

export class UnknownSerumError extends DomainError {
  readonly code = 'UNKNOWN_SERUM'

  constructor(serumId: string) {
    super('There is no serum with this id', { serumId })
  }
}
