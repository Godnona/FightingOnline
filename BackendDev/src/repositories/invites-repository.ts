/**
 * Friend invites: A invites B, and when B accepts, a room is created with both of them in it.
 *
 * pending --accept--> accepted (the room exists)
 * pending --decline / cancel / expire--> declined | cancelled | expired
 */
export const INVITE_STATUSES = ['pending', 'accepted', 'declined', 'cancelled', 'expired'] as const
export type InviteStatus = (typeof INVITE_STATUSES)[number]

/** why an invite ended, for the game to show the right message */
export type InviteEndReason =
  | 'accepted'
  | 'declined'
  | 'cancelled'
  | 'expired'
  | 'player_offline'
  /** one of the two joined a room through another invite or a code */
  | 'player_busy'

export type Invite = {
  id: string
  inviterId: string
  inviteeId: string
  status: InviteStatus
  reason: InviteEndReason | null
  createdAt: Date
  /** until when the invitee can accept */
  expiresAt: Date
  endedAt: Date | null
}

export type CreateInviteResult =
  | { status: 'created'; invite: Invite }
  /** the inviter already has an invite waiting for an answer */
  | { status: 'already_pending' }
  /** the other player had invited this one first: the caller accepts that one instead */
  | { status: 'reverse_pending'; invite: Invite }

export type AcceptInviteResult =
  /** cancelled: the other pending invites of both players, which this one replaces */
  { status: 'accepted'; invite: Invite; cancelled: Invite[] } | { status: 'not_pending' }

/**
 * Lives in memory: invites are short (a minute) and tied to open connections. A Redis version
 * takes its place when the api runs on more than one instance. Every method is one atomic
 * step, so two answers to the same invite can't both win.
 */
export interface InvitesRepository {
  create(data: {
    inviterId: string
    inviteeId: string
    expiresAt: Date
  }): Promise<CreateInviteResult>

  findById(id: string): Promise<Invite | null>

  /** pending -> accepted, and cancels the other pending invites of both players */
  accept(id: string): Promise<AcceptInviteResult>

  /** moves to a final status only if the invite is still in one of `from`; null otherwise */
  end(
    id: string,
    from: InviteStatus[],
    status: InviteStatus,
    reason: InviteEndReason,
  ): Promise<Invite | null>

  /** the player went offline: their pending invites are cancelled. Returns what changed */
  endAllOf(userId: string): Promise<Invite[]>
}
