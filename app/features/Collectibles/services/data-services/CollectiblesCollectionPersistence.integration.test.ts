import { SolScope } from '@metamask/keyring-api';
import fixture from '#app/features/Collectibles/services/clients/fixtures/devnet.json';
import { InMemoryStorageAdapter } from '@metamask/storage-service';
import { createDeferredPromise } from '@metamask/utils';
import { onlineManager, QueryObserver } from '@tanstack/query-core';
import { buildCollectiblesPersistenceHarness } from '#app/features/Collectibles/testUtils/collectiblesStorage';
import {
  COLLECTIBLES_API_SCOPE,
  type CollectiblesApiScope,
} from '#app/features/Collectibles/services/clients/collectiblesApiScope';
import type { WalletCards } from '#app/features/Collectibles/services/clients/CollectiblesApiCard.schema';
import { walletCardsQuery } from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';

const ENVIRONMENT = COLLECTIBLES_API_SCOPE;
const OTHER_ENVIRONMENT: CollectiblesApiScope = 'another-server';
const ADDRESS = 'Wallet1111111111111111111111111111111111111';
const OTHER_ADDRESS = 'AnotherWallet1111111111111111111111111111111';
const NOW = Date.parse('2026-11-12T10:00:00.000Z');
const NAMESPACE = 'CollectiblesApiDataService';
const storageKey = (environment = ENVIRONMENT, address = ADDRESS): string =>
  `ownedCards:${environment}:${address}`;
const pokemon = {
  id: 'pokemon',
  name: 'Pokémon',
  sortOrder: 1,
  iconUrl: 'https://example.com/packCategoryIcons/pokemon.svg',
};
const card = (externalId = 'owned-card') => ({
  ...fixture.card,
  categoryId: pokemon.id,
  cardId: `pack_partner:${SolScope.Devnet}:${externalId}`,
  external_id: externalId,
});
const collection = (items = [card()]) => ({
  items,
  categories: items.length ? [pokemon] : [],
  totalInsuredValue: items.length ? fixture.card.insuredValue : '0',
  asOf: new Date(NOW).toISOString(),
  nextCursor: null,
});
const snapshot = (items = [card()]) => ({
  version: 2,
  updatedAt: NOW,
  collection: collection(items),
});
const response = (body: unknown, httpStatus = 200): Response =>
  ({
    ok: httpStatus >= 200 && httpStatus < 300,
    status: httpStatus,
    json: async () => body,
  }) as Response;
const cardsResponse = (cards = [card()]): Response =>
  response(collection(cards));

/** Storage, HTTP client and the UI query bridge run for real. */
describe('Collectibles collection persistence', () => {
  const cleanups: (() => void)[] = [];
  const setup = (
    storage = new InMemoryStorageAdapter(),
  ): ReturnType<typeof buildCollectiblesPersistenceHarness> => {
    const harness = buildCollectiblesPersistenceHarness(storage);
    cleanups.push(harness.cleanup);
    return harness;
  };
  const flush = async (): Promise<void> => jest.advanceTimersByTimeAsync(0);

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, advanceTimers: true });
    onlineManager.setOnline(true);
  });
  afterEach(() => {
    cleanups
      .splice(0)
      .reverse()
      .forEach((cleanup) => cleanup());
    onlineManager.setOnline(true);
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('shares one owned collection read between observers on forced refresh', async () => {
    const harness = setup();
    harness.fetchMock.mockResolvedValue(cardsResponse());
    const queryKey = walletCardsQuery({ address: ADDRESS }).queryKey;
    const firstObserver = new QueryObserver<WalletCards>(harness.ui, {
      queryKey,
    });
    const secondObserver = new QueryObserver<WalletCards>(harness.ui, {
      queryKey,
    });
    cleanups.push(
      firstObserver.subscribe(() => undefined),
      secondObserver.subscribe(() => undefined),
    );
    await flush();
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);
    const original = firstObserver.getCurrentResult().data;
    expect(original?.items).toHaveLength(1);
    expect(original?.items[0].insuredValue).toBe(fixture.card.insuredValue);
    expect(secondObserver.getCurrentResult().data).toEqual(original);
    const refresh = createDeferredPromise<Response>();
    harness.fetchMock.mockReturnValue(refresh.promise);

    const refreshing = harness.ui.invalidateQueries({ queryKey, exact: true });
    await flush();

    expect(harness.fetchMock).toHaveBeenCalledTimes(2);
    expect(firstObserver.getCurrentResult().data).toEqual(original);
    refresh.resolve(cardsResponse([]));
    await refreshing;
    await flush();
    expect(firstObserver.getCurrentResult().data).toEqual(collection([]));
    expect(secondObserver.getCurrentResult().data).toEqual(collection([]));
    // Observers re-read stale background data: reads use the default staleTime.
    expect(harness.fetchMock).toHaveBeenCalledTimes(3);
  });

  it('restores the complete collection after an offline restart without HTTP', async () => {
    const storage = new InMemoryStorageAdapter();
    const first = setup(storage);
    first.fetchMock.mockResolvedValue(cardsResponse());
    const original = await first.service.getWalletCards(ENVIRONMENT, {
      address: ADDRESS,
    });
    await flush();
    first.cleanup();
    onlineManager.setOnline(false);
    const restarted = setup(storage);

    const restored = await restarted.ui.query<WalletCards>({
      queryKey: walletCardsQuery({ address: ADDRESS }).queryKey,
      networkMode: 'always',
    });

    expect(restored).toEqual(original);
    expect(restarted.fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the previous complete collection when a refresh returns a partial page', async () => {
    const storage = new InMemoryStorageAdapter({
      [NAMESPACE]: { [storageKey()]: snapshot() },
    });
    const first = setup(storage);
    first.fetchMock.mockResolvedValue(
      response({ ...collection([]), nextCursor: 'another-page' }),
    );

    await expect(
      first.service.getWalletCards(ENVIRONMENT, { address: ADDRESS }),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE', retryable: false });

    onlineManager.setOnline(false);
    await expect(
      first.service.getWalletCards(ENVIRONMENT, { address: ADDRESS }),
    ).resolves.toEqual(collection());
    first.cleanup();
    const restarted = setup(storage);
    await expect(
      restarted.service.getWalletCards(ENVIRONMENT, { address: ADDRESS }),
    ).resolves.toEqual(collection());
    expect(restarted.fetchMock).not.toHaveBeenCalled();
  });

  it('restores the last complete legacy snapshot when the current snapshot is partial', async () => {
    const { categories: _categories, ...legacyCollection } = collection();
    const storage = new InMemoryStorageAdapter({
      [NAMESPACE]: {
        [storageKey()]: {
          ...snapshot(),
          collection: { ...collection([]), nextCursor: 'another-page' },
        },
      },
      PackPartnerDataService: {
        [storageKey()]: { ...snapshot(), collection: legacyCollection },
      },
    });
    onlineManager.setOnline(false);
    const harness = setup(storage);

    const restored = await harness.service.getWalletCards(ENVIRONMENT, {
      address: ADDRESS,
    });
    const balance = await harness.service.getWalletCardsBalance(ENVIRONMENT, {
      address: ADDRESS,
    });

    expect(restored).toEqual({ ...legacyCollection, categories: [] });
    expect(balance).toEqual({
      totalInsuredValue: fixture.card.insuredValue,
      asOf: collection().asOf,
    });
    expect(harness.fetchMock).not.toHaveBeenCalled();
  });

  it('removes snapshots from both service namespaces on wallet reset', async () => {
    const storage = new InMemoryStorageAdapter({
      PackPartnerDataService: { [storageKey()]: snapshot() },
      [NAMESPACE]: { [storageKey()]: snapshot() },
    });
    const harness = setup(storage);

    await harness.service.clearCache();

    expect(await storage.getAllKeys(NAMESPACE)).toEqual([]);
    expect(await storage.getAllKeys('PackPartnerDataService')).toEqual([]);
  });

  it('removes persisted snapshots after the data service messenger is destroyed', async () => {
    const storage = new InMemoryStorageAdapter({
      PackPartnerDataService: { [storageKey()]: snapshot() },
      [NAMESPACE]: { [storageKey()]: snapshot() },
    });
    const { service, messenger } = setup(storage);
    service.destroy();
    messenger.clearSubscriptions();

    await service.clearCache();

    expect(await storage.getAllKeys(NAMESPACE)).toEqual([]);
    expect(await storage.getAllKeys('PackPartnerDataService')).toEqual([]);
  });

  it('discards an incompatible POC snapshot without inventing API fields', async () => {
    const { external_id: externalId, ...previousCard } = fixture.card;
    const storage = new InMemoryStorageAdapter({
      [NAMESPACE]: {
        [storageKey()]: {
          version: 2,
          updatedAt: NOW,
          collection: {
            items: [{ ...previousCard, mint: externalId }],
            totalInsuredValue: fixture.card.insuredValue,
            asOf: new Date(NOW).toISOString(),
            nextCursor: null,
          },
        },
      },
    });
    onlineManager.setOnline(false);
    const harness = setup(storage);

    await expect(
      harness.service.getWalletCards(ENVIRONMENT, { address: ADDRESS }),
    ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(harness.fetchMock).not.toHaveBeenCalled();
  });

  it('publishes a recent snapshot before the online restart refresh completes', async () => {
    const storage = new InMemoryStorageAdapter();
    const first = setup(storage);
    first.fetchMock.mockResolvedValue(cardsResponse());
    await first.service.getWalletCards(ENVIRONMENT, { address: ADDRESS });
    await flush();
    first.cleanup();
    const refreshed = createDeferredPromise<Response>();
    const restarted = setup(storage);
    restarted.fetchMock.mockReturnValue(refreshed.promise);
    const observer = new QueryObserver<WalletCards>(restarted.ui, {
      queryKey: walletCardsQuery({ address: ADDRESS }).queryKey,
      networkMode: 'always',
    });
    const visibleCardIds: string[][] = [];
    cleanups.push(
      observer.subscribe(({ data }) => {
        if (data) visibleCardIds.push(data.items.map(({ cardId }) => cardId));
      }),
    );

    await flush();

    expect(visibleCardIds).toContainEqual([
      `pack_partner:${SolScope.Devnet}:owned-card`,
    ]);
    expect(restarted.fetchMock).toHaveBeenCalledTimes(1);
    refreshed.resolve(cardsResponse([card('new-card')]));
    await flush();
    expect(
      observer.getCurrentResult().data?.items.map(({ cardId }) => cardId),
    ).toEqual([`pack_partner:${SolScope.Devnet}:new-card`]);
  });

  it('persists a successful empty collection instead of restoring sold cards', async () => {
    const storage = new InMemoryStorageAdapter();
    const first = setup(storage);
    first.fetchMock
      .mockResolvedValueOnce(cardsResponse())
      .mockResolvedValueOnce(cardsResponse([]));
    await first.service.getWalletCards(ENVIRONMENT, { address: ADDRESS });

    await first.service.invalidateQueries({
      queryKey: walletCardsQuery({ address: ADDRESS }).queryKey,
    });
    await flush();
    first.cleanup();
    onlineManager.setOnline(false);
    const restarted = setup(storage);

    await expect(
      restarted.service.getWalletCards(ENVIRONMENT, { address: ADDRESS }),
    ).resolves.toEqual(collection([]));
    expect(restarted.fetchMock).not.toHaveBeenCalled();
  });

  it('isolates stored collections by wallet and network', async () => {
    const storage = new InMemoryStorageAdapter({
      [NAMESPACE]: {
        [storageKey(ENVIRONMENT, OTHER_ADDRESS)]: snapshot([
          card('other-wallet-card'),
        ]),
        [storageKey(OTHER_ENVIRONMENT, ADDRESS)]: snapshot([
          card('other-network-card'),
        ]),
      },
    });
    onlineManager.setOnline(false);
    const { service, fetchMock } = setup(storage);

    await expect(
      service.getWalletCards(ENVIRONMENT, { address: ADDRESS }),
    ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    const otherWallet = await service.getWalletCards(ENVIRONMENT, {
      address: OTHER_ADDRESS,
    });

    expect(otherWallet.items.map(({ cardId }) => cardId)).toEqual([
      `pack_partner:${SolScope.Devnet}:other-wallet-card`,
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([42, '', ' \t '])(
    'rejects a stored card with blank card ID %p offline',
    async (nftAddress) => {
      const storage = new InMemoryStorageAdapter({
        [NAMESPACE]: {
          [storageKey()]: {
            ...snapshot(),
            collection: {
              ...collection(),
              items: [{ ...card(), cardId: nftAddress }],
            },
          },
        },
      });
      onlineManager.setOnline(false);
      const { service, fetchMock } = setup(storage);

      await expect(
        service.getWalletCards(ENVIRONMENT, { address: ADDRESS }),
      ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });

      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('restores the saved collection after transient disk and HTTP failures', async () => {
    const storage = new InMemoryStorageAdapter({
      [NAMESPACE]: {
        [storageKey()]: snapshot(),
      },
    });
    jest.spyOn(storage, 'getItem').mockResolvedValueOnce({
      error: new Error('Transient disk read failure'),
    });
    const { service, fetchMock } = setup(storage);
    fetchMock.mockResolvedValue(response({}, 503));
    await expect(
      service.getWalletCards(ENVIRONMENT, { address: ADDRESS }),
    ).rejects.toThrow('HTTP 503');
    fetchMock.mockClear();
    onlineManager.setOnline(false);

    const restored = await service.getWalletCards(ENVIRONMENT, {
      address: ADDRESS,
    });

    expect(restored.items.map(({ cardId }) => cardId)).toEqual([
      `pack_partner:${SolScope.Devnet}:owned-card`,
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never persists the pack catalogue alongside the owned collection', async () => {
    const storage = new InMemoryStorageAdapter();
    const { service, fetchMock } = setup(storage);
    fetchMock.mockImplementation(async (url) =>
      typeof url === 'string' && url.includes('/pack-types')
        ? response(fixture.catalogue)
        : cardsResponse(),
    );
    await service.getPackTypes(ENVIRONMENT, { sort: 'featured' });
    await service.getWalletCards(ENVIRONMENT, { address: ADDRESS });
    await flush();

    expect(await storage.getAllKeys(NAMESPACE)).toEqual([storageKey()]);
  });

  it('clears a pending snapshot write before a reset can finish', async () => {
    const storage = new InMemoryStorageAdapter();
    const writeStarted = createDeferredPromise();
    const releaseWrite = createDeferredPromise();
    const write = storage.setItem.bind(storage);
    jest.spyOn(storage, 'setItem').mockImplementationOnce(async (...args) => {
      writeStarted.resolve();
      await releaseWrite.promise;
      await write(...args);
    });
    const clear = jest.spyOn(storage, 'clear');
    const first = setup(storage);
    first.fetchMock.mockResolvedValue(cardsResponse());
    await first.service.getWalletCards(ENVIRONMENT, { address: ADDRESS });
    await writeStarted.promise;

    const reset = first.service.clearCache();
    await flush();

    expect(clear).not.toHaveBeenCalled();
    releaseWrite.resolve();
    await reset;
    expect(clear).toHaveBeenCalledWith(NAMESPACE);
    expect(await storage.getAllKeys(NAMESPACE)).toEqual([]);
    first.cleanup();
    onlineManager.setOnline(false);
    const restarted = setup(storage);
    await expect(
      restarted.service.getWalletCards(ENVIRONMENT, { address: ADDRESS }),
    ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(restarted.fetchMock).not.toHaveBeenCalled();
  });

  it('discards a snapshot read that finishes after the wallet is reset', async () => {
    const storage = new InMemoryStorageAdapter();
    const readStarted = createDeferredPromise();
    const releaseRead = createDeferredPromise();
    jest.spyOn(storage, 'getItem').mockImplementationOnce(async () => {
      readStarted.resolve();
      await releaseRead.promise;
      return { result: snapshot() };
    });
    const { service, fetchMock } = setup(storage);
    const pending = service.getWalletCards(ENVIRONMENT, { address: ADDRESS });
    await readStarted.promise;

    await service.clearCache();
    releaseRead.resolve();

    await expect(pending).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    onlineManager.setOnline(false);
    await expect(
      service.getWalletCards(ENVIRONMENT, { address: ADDRESS }),
    ).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
