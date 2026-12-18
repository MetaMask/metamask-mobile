import type { CollectiblesApiClient } from './CollectiblesApi.types';
import { createCollectiblesRequest } from './collectiblesApiRequest';

/** Read Collectibles API responses in the original wire format, including base units. */
export function createCollectiblesApiHttpClient(
  baseUrl: string,
  getAccessToken: () => Promise<string>,
  fetcher?: typeof fetch,
): CollectiblesApiClient {
  const read = createCollectiblesRequest(baseUrl, getAccessToken, fetcher);
  const partner = 'providers/pack_partner';
  return {
    signingEnabled: true,
    preparePurchase: async (body) => read(`${partner}/purchases`, { body }),
    prepareBuyback: async (body) => read(`${partner}/buybacks`, { body }),
    submit: async (body) => read(`${partner}/transactions`, { body }),
    transactions: async (query) => read(`${partner}/transactions`, { query }),
    open: async (packId) =>
      read(`packs/${encodeURIComponent(packId)}/open`, { body: {} }),
    opening: async (packId) => read(`packs/${encodeURIComponent(packId)}/open`),
    getWalletCards: async (address, signal, filters) =>
      read(`wallets/${encodeURIComponent(address)}/cards`, {
        signal,
        query: { ...filters },
      }),
    getWalletCardsBalance: async (address) =>
      read(`wallets/${encodeURIComponent(address)}/cards/balance`),
    getCard: async (cardId, includeOffer) =>
      read(`cards/${encodeURIComponent(cardId)}`, { query: { includeOffer } }),
    getPackTypeCards: async (packType, cursor, limit) =>
      read(`pack-types/${encodeURIComponent(packType)}/cards`, {
        query: { cursor, limit },
      }),
    getPackTypes: async ({ sort = 'featured', ...filters }) =>
      read('pack-types', { query: { sort, ...filters } }),
    getPackType: async ({ packType }) =>
      read(`pack-types/${encodeURIComponent(packType)}`),
    getPackTypeStats: async ({ packType, ...query }) =>
      read(`pack-types/${encodeURIComponent(packType)}/stats`, { query }),
    getPackTypeEpicIntervals: async ({ packType, limit }) =>
      read(`pack-types/${encodeURIComponent(packType)}/epic-intervals`, {
        query: { limit },
      }),
    getPacks: async (query) => read('packs', { query: { ...query } }),
    getPackCategories: async () => read('pack-categories'),
    getCardStats: async ({ cardId }) =>
      read(`cards/${encodeURIComponent(cardId)}/stats`),
    getPack: async ({ packId }) => read(`packs/${encodeURIComponent(packId)}`),
    getWalletStats: async ({ address }) =>
      read(`wallets/${encodeURIComponent(address)}/stats`),
    getWalletLeaderboard: async (query) =>
      read('wallets/leaderboard', { query: { ...query } }),
    getWalletPacks: async ({ account, ...query }) =>
      read(`wallets/${encodeURIComponent(account.address)}/packs`, { query }),
    getWalletsPokedex: async ({ accounts, generation }) =>
      read('wallets/pokedex', {
        query: {
          addresses: accounts.map(({ address }) => address).join(','),
          generation,
        },
      }),
    getWalletsStats: async ({ accounts }) =>
      read('wallets/stats', {
        query: {
          addresses: accounts.map(({ address }) => address).join(','),
        },
      }),
  };
}
