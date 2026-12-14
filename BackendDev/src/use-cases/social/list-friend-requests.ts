import type { FriendsRepository, PendingRequest } from '@/repositories/friends-repository'

export type FriendRequestsResponse = { incoming: PendingRequest[]; outgoing: PendingRequest[] }

export class ListFriendRequestsUseCase {
  constructor(private readonly friends: FriendsRepository) {}

  async execute({ userId }: { userId: string }): Promise<FriendRequestsResponse> {
    const [incoming, outgoing] = await Promise.all([
      this.friends.listIncomingRequests(userId),
      this.friends.listOutgoingRequests(userId),
    ])
    return { incoming, outgoing }
  }
}
