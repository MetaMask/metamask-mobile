import type {
  CollectiblesAccount,
  IndexedPack,
  IndexedPayment,
  PageRequest,
} from './CollectiblesApiClient';
import {
  devnetOpenings,
  devnetSnapshotTime,
  MockCollectiblesApiClient,
} from './MockCollectiblesApiClient';
import {
  PACK_PARTNER_ENVIRONMENT,
  type PackPartnerEnvironment,
} from '../../providers/pack-partner/constants/environment';
import type {
  CollectiblesCommentTarget,
  CollectiblesPackFeedItem,
  CollectiblesPublicPack,
  CollectiblesSocialApiClient,
  CollectiblesSocialProfile,
  ProfileFavoritePack,
} from './CollectiblesSocialApiClient';

// Social owns these fictional identities and relationships. Public actors never expose linked wallets.
const profiles: CollectiblesSocialProfile[] = [
  {
    profileId: '00000000-0000-4000-8000-000000000001',
    displayName: 'You',
    username: 'collector',
    followerCount: 12,
    isFollowing: false,
    bio: 'Building a collection, one pack at a time.',
  },
  {
    profileId: '00000000-0000-4000-8000-000000000002',
    displayName: 'Maya',
    username: 'mayacollects',
    followerCount: 248,
    isFollowing: true,
    bio: 'Collecting Pokémon and sharing the best pulls.',
  },
  {
    profileId: '00000000-0000-4000-8000-000000000003',
    displayName: 'Alex',
    username: 'alexcards',
    followerCount: 182,
    isFollowing: false,
    bio: 'Graded cards and the occasional lucky pull.',
  },
].map((profile) => ({
  ...profile,
  accounts: [],
  avatarUrl: null,
  leaderboardOptIn: true,
}));
const [viewer, maya, alex] = profiles;
type Request<Method extends keyof CollectiblesSocialApiClient> = Parameters<
  CollectiblesSocialApiClient[Method]
>[0];
type Response<Method extends keyof CollectiblesSocialApiClient> = ReturnType<
  CollectiblesSocialApiClient[Method]
>;

function page<Item>(
  items: Item[],
  { limit = 20, cursor }: PageRequest,
  id: (item: Item) => string,
) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError('Social page size must be between 1 and 100');
  const after =
    cursor === undefined
      ? 0
      : items.findIndex((item) => id(item) === cursor) + 1;
  if (cursor !== undefined && after === 0)
    throw new RangeError('Unknown Social cursor');
  const slice = items.slice(after, after + limit);
  return {
    items: slice,
    nextCursor:
      after + slice.length < items.length && slice.length
        ? id(slice[slice.length - 1])
        : null,
  };
}

function publicPayment(payment: IndexedPayment | null, now: number) {
  if (!payment) return null;
  const { amount, token, amountUsd, occurredAt } = payment;
  return {
    amount,
    token,
    amountUsd,
    occurredAt: devnetSnapshotTime(occurredAt, now),
  };
}

function packPost(
  pack: IndexedPack,
  actor: CollectiblesSocialProfile,
  now: number,
): CollectiblesPackFeedItem | undefined {
  if (!pack.opening) return undefined;
  const occurredAt = devnetSnapshotTime(pack.opening.occurredAt, now);
  const snapshot: CollectiblesPublicPack = {
    ...pack,
    opening: { occurredAt },
    purchase: publicPayment(pack.purchase, now),
    buyback: publicPayment(pack.buyback, now),
    buyer: null,
    recipient: null,
  };
  return {
    itemId: pack.packId,
    type: 'collectible_pack',
    actor,
    timestamp: occurredAt,
    engagement: { likes: 24, comments: 1, likedByViewer: false },
    data: { pack: snapshot, caption: null },
  };
}

const comment = (target: CollectiblesCommentTarget) => ({
  commentId: '00000000-0000-4000-8000-000000000004',
  target: { targetType: target.targetType, targetId: target.targetId },
  author: alex,
  text: 'Great pull!',
  createdAt: new Date(Date.now()).toISOString(),
  parentId: null,
});

/** Fixed Social responses for the active network. Only indexed devnet openings have public fixture posts. */
export class MockCollectiblesSocialApiClient
  implements CollectiblesSocialApiClient
{
  readonly #wallets = new Map<string, CollectiblesAccount>();
  readonly #posts: CollectiblesPackFeedItem[];
  readonly #collectibles: MockCollectiblesApiClient;

  constructor(environment: PackPartnerEnvironment = PACK_PARTNER_ENVIRONMENT) {
    this.#collectibles = new MockCollectiblesApiClient(environment);
    const now = Date.now();
    const samples = environment === 'devnet' ? devnetOpenings : [];
    // Link only the synthetic recipients shared with the indexed fixtures. Never expose these links in public Social reads.
    const profilesByWallet = new Map<string, CollectiblesSocialProfile>();
    for (const [profile, model] of [
      [maya, 'pack_partner:pokemon_25'],
      [viewer, 'pack_partner:pokemon_50'],
      [alex, 'pack_partner:onepiece_50'],
    ] as const) {
      const recipient = samples.find(
        (row) => row.packType === model && row.card?.rarity === 'epic',
      )?.recipient;
      if (recipient) {
        this.#wallets.set(profile.profileId, recipient);
        profilesByWallet.set(recipient.address, profile);
      }
    }
    this.#posts = samples
      .flatMap((pack) => {
        const profile =
          pack.recipient && profilesByWallet.get(pack.recipient.address);
        const item = profile && packPost(pack, profile, now);
        return item ? [item] : [];
      })
      .sort((left, right) => right.timestamp.localeCompare(left.timestamp));
  }

  async getPackSocialContext({
    packTypes,
  }: Request<'getPackSocialContext'>): Response<'getPackSocialContext'> {
    return Object.fromEntries(
      packTypes.map((packType) => {
        const posts = this.#posts.filter(
          (item) => item.data.pack.packType === packType,
        );
        const friends = posts.filter((item) => item.actor.isFollowing);
        return [
          packType,
          {
            friends: [
              ...new Map(
                friends.map(({ actor }) => [actor.profileId, actor]),
              ).values(),
            ],
            friendOpenings: friends.length,
            // The capture has openings, but no verified purchase receipts.
            topBuyer: null,
            lastFriendEpic:
              friends.find((item) => item.data.pack.card?.rarity === 'epic') ??
              null,
          },
        ];
      }),
    );
  }

  async getLeaderboard(
    request: Request<'getLeaderboard'>,
  ): Response<'getLeaderboard'> {
    const summaries = await Promise.all(
      profiles.map(async (profile) => {
        const account = this.#wallets.get(profile.profileId);
        if (!account) return null;
        const summary = await this.#collectibles.getWalletSummary({
          accounts: [account],
        });
        const score = {
          collectibleVolume:
            summary.spentUsd === null ? null : Number(summary.spentUsd),
          collectiblePacks: summary.openedPackCount,
          collectibleEpic: summary.epicCount,
          collectiblePokedex: summary.pokedexCompletedCount,
        }[request.sort];
        return score === null ? null : { profile, summary, score };
      }),
    );
    const rows = summaries.filter((row) => row !== null);
    rows.sort(
      (left, right) =>
        right.score - left.score ||
        left.profile.profileId.localeCompare(right.profile.profileId),
    );
    return page(
      rows.map(({ profile, summary }, index) => ({
        rank: index + 1,
        profile,
        summary,
      })),
      request,
      (row) => row.profile.profileId,
    );
  }

  async getFeed(request: Request<'getFeed'>): Response<'getFeed'> {
    return page(
      this.#posts.filter(
        ({ actor }) =>
          (!request.profileId || actor.profileId === request.profileId) &&
          (request.scope !== 'following' || actor.isFollowing),
      ),
      request,
      (item) => item.itemId,
    );
  }

  async getProfile({
    profileId,
  }: Request<'getProfile'>): Response<'getProfile'> {
    return profiles.find((profile) => profile.profileId === profileId) ?? null;
  }

  async setFollow({
    profileId,
    following,
  }: Request<'setFollow'>): Response<'setFollow'> {
    const profile = await this.getProfile({ profileId });
    if (!profile) throw new Error('Unknown Social profile');
    return {
      ...profile,
      isFollowing: following,
      followerCount:
        profile.followerCount + Number(following) - Number(profile.isFollowing),
    };
  }

  async getProfileFavoritePacks({
    profileId,
  }: Request<'getProfileFavoritePacks'>): Response<'getProfileFavoritePacks'> {
    const favorites = new Map<string, ProfileFavoritePack>();
    for (const item of this.#posts) {
      if (item.actor.profileId !== profileId) continue;
      const { packType, packName } = item.data.pack;
      favorites.set(packType, {
        packType,
        packName,
        openedCount: (favorites.get(packType)?.openedCount ?? 0) + 1,
      });
    }
    return [...favorites.values()].sort(
      (left, right) =>
        right.openedCount - left.openedCount ||
        left.packType.localeCompare(right.packType),
    );
  }

  async getProfileCollectibles(
    request: Request<'getProfileCollectibles'>,
  ): Response<'getProfileCollectibles'> {
    const packs = this.#posts
      .filter(({ actor }) => actor.profileId === request.profileId)
      .map(({ data }) => data.pack);
    return page(packs, request, (item) => item.packId);
  }

  async getProfilePokedex({
    profileId,
    generation,
  }: Request<'getProfilePokedex'>): Response<'getProfilePokedex'> {
    if (!profiles.some((profile) => profile.profileId === profileId))
      throw new Error('Unknown Social profile');
    const linked = this.#wallets.get(profileId);
    if (!linked) return { entries: [], completedCount: 0, totalCount: 0 };
    return this.#collectibles.getPokedex({ accounts: [linked], generation });
  }

  async getComments(request: Request<'getComments'>): Response<'getComments'> {
    const post = this.#posts.find(
      (item) =>
        item.type === request.targetType && item.itemId === request.targetId,
    );
    return page(
      post ? [{ ...comment(request), createdAt: post.timestamp }] : [],
      request,
      (item) => item.commentId,
    );
  }

  async addComment(request: Request<'addComment'>): Response<'addComment'> {
    return {
      ...comment(request),
      author: viewer,
      text: request.text,
      parentId: request.parentId ?? null,
    };
  }

  async setReaction(request: Request<'setReaction'>): Response<'setReaction'> {
    const post = this.#posts.find(
      (item) =>
        item.type === request.targetType && item.itemId === request.targetId,
    );
    if (!post) throw new Error('Unknown Social feed item');
    return {
      ...post,
      engagement: {
        ...post.engagement,
        likes: post.engagement.likes + Number(request.liked),
        likedByViewer: request.liked,
      },
    };
  }

  // The local share composer previews the supplied snapshots; it does not publish a Social V2 item.
  async shareCards({
    draftId,
    cards,
    caption,
  }: Request<'shareCards'>): ReturnType<
    CollectiblesSocialApiClient['shareCards']
  > {
    return {
      itemId: draftId,
      type: 'collectibles_cards',
      actor: viewer,
      timestamp: new Date(Date.now()).toISOString(),
      engagement: { likes: 0, comments: 0, likedByViewer: false },
      data: { cards: [...cards], caption: caption ?? null },
    };
  }
}
