import { DomainError } from './domain-error'

export class RoomNotFoundError extends DomainError {
  readonly code = 'ROOM_NOT_FOUND'

  constructor() {
    super('There is no open room with this code')
  }
}

export class RoomFullError extends DomainError {
  readonly code = 'ROOM_FULL'

  constructor() {
    super('This room is full')
  }
}

export class AlreadyInRoomError extends DomainError {
  readonly code = 'ALREADY_IN_ROOM'

  constructor() {
    super('Leave your current room first')
  }
}

export class NotInRoomError extends DomainError {
  readonly code = 'NOT_IN_ROOM'

  constructor() {
    super('You are not in a room')
  }
}

export class NotRoomHostError extends DomainError {
  readonly code = 'NOT_ROOM_HOST'

  constructor() {
    super('Only the host can do this')
  }
}

export class PlayerNotInRoomError extends DomainError {
  readonly code = 'PLAYER_NOT_IN_ROOM'

  constructor() {
    super('This player is not in your room')
  }
}

export class CannotKickYourselfError extends DomainError {
  readonly code = 'CANNOT_KICK_YOURSELF'

  constructor() {
    super('Use leave to get out of the room')
  }
}

export class UnknownModeError extends DomainError {
  readonly code = 'UNKNOWN_MODE'

  constructor(mode: string) {
    super('There is no game mode with this id', { mode })
  }
}

export class UnknownMapError extends DomainError {
  readonly code = 'UNKNOWN_MAP'

  constructor(mapId: string) {
    super('There is no map with this id', { mapId })
  }
}

/** the selection has started: nobody can join anymore */
export class RoomNotJoinableError extends DomainError {
  readonly code = 'ROOM_NOT_JOINABLE'

  constructor() {
    super('This room has already started')
  }
}

/** settings and start only work while the room is waiting */
export class RoomNotWaitingError extends DomainError {
  readonly code = 'ROOM_NOT_WAITING'

  constructor() {
    super('This can only be done while the room is waiting')
  }
}

export class RoomNotFullError extends DomainError {
  readonly code = 'ROOM_NOT_FULL'

  constructor() {
    super('Every seat must be taken to start')
  }
}
