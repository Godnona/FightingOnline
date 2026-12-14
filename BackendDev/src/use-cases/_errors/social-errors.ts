import { DomainError } from './domain-error'

export class CannotFriendYourselfError extends DomainError {
  readonly code = 'CANNOT_FRIEND_YOURSELF'

  constructor() {
    super('You cannot send a friend request to yourself')
  }
}

export class AlreadyFriendsError extends DomainError {
  readonly code = 'ALREADY_FRIENDS'

  constructor() {
    super('You are already friends with this player')
  }
}

export class FriendRequestAlreadySentError extends DomainError {
  readonly code = 'FRIEND_REQUEST_ALREADY_SENT'

  constructor() {
    super('You already sent a friend request to this player')
  }
}

export class FriendRequestNotFoundError extends DomainError {
  readonly code = 'FRIEND_REQUEST_NOT_FOUND'

  constructor() {
    super('There is no pending friend request with this player')
  }
}

export class FriendLimitReachedError extends DomainError {
  readonly code = 'FRIEND_LIMIT_REACHED'

  constructor(maxFriends: number) {
    super(`A player can have at most ${maxFriends} friends`, { maxFriends })
  }
}

export class NotFriendsError extends DomainError {
  readonly code = 'NOT_FRIENDS'

  constructor() {
    super('You are not friends with this player')
  }
}
