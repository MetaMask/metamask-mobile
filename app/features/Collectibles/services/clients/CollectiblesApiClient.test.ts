import { createCollectiblesApiHttpClient } from './CollectiblesApiClient';
import type {
  CollectiblesApiClient,
  CollectiblesAccount,
} from './CollectiblesApi.types';

const account: CollectiblesAccount = {
  namespace: 'solana',
  address: 'wallet/1',
};
const cases: [string, (api: CollectiblesApiClient) => Promise<unknown>][] = [
  [
    'providers/pack_partner/transactions?wallet=wallet%2F1',
    async (api) => api.transactions({ wallet: account.address }),
  ],
  [
    'providers/pack_partner/transactions?wallet=wallet2&status=pending&cursor=next',
    async (api) =>
      api.transactions({
        wallet: 'wallet2',
        status: 'pending',
        cursor: 'next',
      }),
  ],
  [
    'pack-types/pack_partner%3Apokemon_25/epic-intervals',
    async (api) =>
      api.getPackTypeEpicIntervals({ packType: 'pack_partner:pokemon_25' }),
  ],
  [
    'pack-types/pack_partner%3Apokemon_25/epic-intervals?limit=100',
    async (api) =>
      api.getPackTypeEpicIntervals({
        packType: 'pack_partner:pokemon_25',
        limit: 100,
      }),
  ],
  [
    'providers/pack_partner/transactions?wallet=wallet%2F1&operationId=op',
    async (api) =>
      api.transactions({ wallet: account.address, operationId: 'op' }),
  ],
  [
    'wallets/wallet%2F1/cards?text=Pikachu&category=pokemon',
    async (api) =>
      api.getWalletCards(account.address, undefined, {
        text: 'Pikachu',
        category: 'pokemon',
      }),
  ],
  [
    'wallets/wallet%2F1/cards/balance',
    async (api) => api.getWalletCardsBalance(account.address),
  ],
  [
    'cards/card%2F1?includeOffer=false',
    async (api) => api.getCard('card/1', false),
  ],
  [
    'pack-types/pack_partner%3Apokemon_25/cards?cursor=next%2Fpage&limit=5',
    async (api) =>
      api.getPackTypeCards('pack_partner:pokemon_25', 'next/page', 5),
  ],
  ['pack-types?sort=featured', async (api) => api.getPackTypes({})],
  [
    'pack-types?sort=volume&order=desc&window=7d&category=pokemon',
    async (api) =>
      api.getPackTypes({
        sort: 'volume',
        order: 'desc',
        window: '7d',
        category: 'pokemon',
      }),
  ],
  [
    'pack-types/pack_partner%3Apokemon_25/stats?window=24h',
    async (api) =>
      api.getPackTypeStats({
        packType: 'pack_partner:pokemon_25',
        window: '24h',
      }),
  ],
  [
    'packs?sort=insuredValue&order=desc&from=2026-11-01&to=2026-11-08&rarity=epic&limit=5',
    async (api) =>
      api.getPacks({
        sort: 'insuredValue',
        order: 'desc',
        from: '2026-11-01',
        to: '2026-11-08',
        rarity: 'epic',
        limit: 5,
      }),
  ],
  ['pack-categories', async (api) => api.getPackCategories()],
  [
    'cards/card%2F1/stats',
    async (api) => api.getCardStats({ cardId: 'card/1' }),
  ],
  ['packs/pack%2F1', async (api) => api.getPack({ packId: 'pack/1' })],
  [
    'wallets/wallet%2F1/stats',
    async (api) => api.getWalletStats({ address: account.address }),
  ],
  [
    'wallets/leaderboard?sort=epic&cursor=next&limit=5',
    async (api) =>
      api.getWalletLeaderboard({ sort: 'epic', cursor: 'next', limit: 5 }),
  ],
  [
    'wallets/wallet%2F1/packs?status=opened&rarity=epic&cursor=next&limit=5',
    async (api) =>
      api.getWalletPacks({
        account,
        status: 'opened',
        rarity: 'epic',
        cursor: 'next',
        limit: 5,
      }),
  ],
  [
    'wallets/pokedex?addresses=wallet%2F1%2Cwallet2&generation=1',
    async (api) =>
      api.getWalletsPokedex({
        accounts: [account, { ...account, address: 'wallet2' }],
        generation: 1,
      }),
  ],
  [
    'wallets/stats?addresses=wallet%2F1%2Cwallet2',
    async (api) =>
      api.getWalletsStats({
        accounts: [account, { ...account, address: 'wallet2' }],
      }),
  ],
];

describe('Collectibles API read routes', () => {
  it.each(cases)(
    'forwards GET %s without mapping the response',
    async (path, read) => {
      const payload = { amount: '9007199254740993', external_id: 'opaque/id' };
      const fetcher = jest
        .fn()
        .mockResolvedValue({ ok: true, json: async () => payload });
      const api = createCollectiblesApiHttpClient(
        'https://collectibles.test',
        async () => 'token',
        fetcher,
      );

      const result = await read(api);

      expect(result).toBe(payload);
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(fetcher).toHaveBeenCalledWith(
        `https://collectibles.test/v1/${path}`,
        expect.objectContaining({
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: 'Bearer token',
          },
        }),
      );
      expect(fetcher.mock.calls[0][1]).not.toHaveProperty('body');
    },
  );
});
