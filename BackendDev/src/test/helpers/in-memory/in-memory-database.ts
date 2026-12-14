import type {
  Character,
  FriendRequest,
  Friendship,
  InventoryItem,
  Match,
  MatchPlayer,
  PasswordResetToken,
  RefreshToken,
  Room,
  RoomMember,
  Serum,
  SerumKit,
  User,
  UserIdentity,
} from '@/generated/prisma/client'

const CREATED = new Date('2026-12-04T00:00:00.000Z')

/** the same catalog the inventory migration writes */
const catalogCharacters = (): Character[] =>
  [
    ['char_rx9', 'Rx9'],
    ['char_xandros', 'Xandros'],
  ].map(([id, name]) => ({ id: id!, name: name!, active: true, createdAt: CREATED }))

const catalogSerums = (): Serum[] =>
  ['pink', 'blue', 'red', 'green', 'purple'].map((color) => ({
    id: `serum_${color}`,
    name: `${color[0]!.toUpperCase()}${color.slice(1)} Serum`,
    active: true,
    metadata: null,
    createdAt: CREATED,
  }))

export class InMemoryDatabase {
  users: User[] = []
  identities: UserIdentity[] = []
  refreshTokens: RefreshToken[] = []
  passwordResetTokens: PasswordResetToken[] = []
  friendRequests: FriendRequest[] = []
  friendships: Friendship[] = []
  rooms: Room[] = []
  roomMembers: RoomMember[] = []
  characters: Character[] = catalogCharacters()
  serums: Serum[] = catalogSerums()
  inventoryItems: InventoryItem[] = []
  serumKits: SerumKit[] = []
  matches: Match[] = []
  matchPlayers: MatchPlayer[] = []
}

export const equalsIgnoringCase = (a: string | null | undefined, b: string) =>
  a?.toLowerCase() === b.toLowerCase()
