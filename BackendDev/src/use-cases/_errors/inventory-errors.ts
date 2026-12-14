import { DomainError } from './domain-error'

export class SerumNotOwnedError extends DomainError {
  readonly code = 'SERUM_NOT_OWNED'

  constructor(serumIds: string[]) {
    super('The player does not own these serums', { serumIds })
  }
}
