import { createUIQueryClient } from '@metamask/react-data-query';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MessengerActions,
  type MessengerEvents,
  type MockAnyNamespace,
} from '@metamask/messenger';
import {
  SocialService,
  type SocialServiceMessenger,
} from '@metamask/social-controllers';
import type { Json } from '@metamask/utils';
import {
  buildOpenPositionsQueryKey,
  buildPaginatedOpenPositionsQueryKey,
} from '../../../../util/social/traderProfileQueries';
import { getSocialOpenPositionsCacheFilter } from './usePerpsCanPostPosition';

/**
 * Runs the real Core `SocialService` behind the same `createUIQueryClient`
 * path the app uses, to pin what the hook mocks cannot see: the service serves
 * open positions from its own cache for a minute, and the invalidation filter
 * the market page sends reaches that cache.
 */

const BASE_URL = 'https://social.test';
const LINKED_ADDRESS = '0x0000000000000000000000000000000000000001';
const OTHER_ADDRESS = '0x0000000000000000000000000000000000000002';

type RootMessenger = Messenger<
  MockAnyNamespace,
  MessengerActions<SocialServiceMessenger>,
  MessengerEvents<SocialServiceMessenger>
>;

const ethLong = {
  positionId: 'social-eth-long',
  tokenSymbol: 'ETH',
  tokenName: 'Ethereum',
  tokenAddress: 'ETH',
  chain: 'hyperliquid',
  positionAmount: 1,
  isOpen: true,
  boughtUsd: 2500,
  soldUsd: 0,
  realizedPnl: 0,
  costBasis: 2500,
  trades: [],
  lastTradeAt: 1_700_000_000,
  perpPositionType: 'long',
  perpLeverage: 3,
};

const positionsBody = (positions: Json[]): Json => ({
  positions,
  pagination: { hasMore: false },
});

const jsonResponse = (
  body: Json,
): { ok: boolean; status: number; json: () => Promise<Json> } => ({
  ok: true,
  status: 200,
  json: async (): Promise<Json> => body,
});

const setup = (): {
  service: SocialService;
  queryClient: ReturnType<typeof createUIQueryClient>;
} => {
  const root: RootMessenger = new Messenger({ namespace: MOCK_ANY_NAMESPACE });
  root.registerActionHandler(
    'AuthenticationController:getBearerToken',
    async () => 'token',
  );
  const serviceMessenger: SocialServiceMessenger = new Messenger({
    namespace: 'SocialService',
    parent: root,
  });
  root.delegate({
    messenger: serviceMessenger,
    actions: ['AuthenticationController:getBearerToken'],
  });
  const service = new SocialService({
    messenger: serviceMessenger,
    baseUrl: BASE_URL,
  });

  const queryClient = createUIQueryClient(
    ['SocialService'],
    {
      call: async (method: string, ...params: Json[]): Promise<Json> =>
        // @ts-expect-error The adapter erases the action/params pairing.
        (await root.call(method, ...params)) as Json,
      subscribe: (): undefined => undefined,
      unsubscribe: (): undefined => undefined,
    },
    { defaultOptions: { queries: { retry: false } } },
  );

  return { service, queryClient };
};

describe('Post to feed open positions reload with Core SocialService', () => {
  const mockFetch = jest.fn();
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = mockFetch;
    mockFetch.mockReset();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('keeps serving the list from before the fill when only the UI query reloads', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse(positionsBody([])))
      .mockResolvedValueOnce(jsonResponse(positionsBody([ethLong])));
    const { queryClient } = setup();
    const queryKey = buildOpenPositionsQueryKey(LINKED_ADDRESS);

    await queryClient.query({ queryKey, staleTime: 0 });
    const reloaded = await queryClient.query({ queryKey, staleTime: 0 });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(reloaded).toStrictEqual(positionsBody([]));
  });

  it('reloads from the API once the hook filter clears the service cache', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse(positionsBody([])))
      .mockResolvedValueOnce(jsonResponse(positionsBody([ethLong])));
    const { service, queryClient } = setup();
    const queryKey = buildOpenPositionsQueryKey(LINKED_ADDRESS);

    await queryClient.query({ queryKey, staleTime: 0 });
    await service.invalidateQueries(
      getSocialOpenPositionsCacheFilter(LINKED_ADDRESS),
    );
    const reloaded = await queryClient.query({ queryKey, staleTime: 0 });

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(reloaded).toStrictEqual(positionsBody([ethLong]));
  });

  it('does not call the API when the filter clears the cache', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(positionsBody([])));
    const { service, queryClient } = setup();

    await queryClient.query({
      queryKey: buildOpenPositionsQueryKey(LINKED_ADDRESS),
      staleTime: 0,
    });
    await service.invalidateQueries(
      getSocialOpenPositionsCacheFilter(LINKED_ADDRESS),
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('reaches the cache of every page of a paged open-positions read', async () => {
    mockFetch.mockResolvedValue(jsonResponse(positionsBody([])));
    const { service, queryClient } = setup();
    // The paged read sends the page to the service as `{ addressOrId, limit, page }`.
    const [action, options] =
      buildPaginatedOpenPositionsQueryKey(LINKED_ADDRESS);
    const readPage = async (page: number): Promise<unknown> =>
      queryClient.query({
        queryKey: [action, { ...options, page }],
        staleTime: 0,
      });

    await readPage(1);
    await readPage(2);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(String(mockFetch.mock.calls[1][0])).toContain('page=2');

    await service.invalidateQueries(
      getSocialOpenPositionsCacheFilter(LINKED_ADDRESS),
    );
    await readPage(1);
    await readPage(2);

    expect(mockFetch).toHaveBeenCalledTimes(4);
  });

  it('leaves the cached positions of other traders alone', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse(positionsBody([ethLong])))
      .mockResolvedValueOnce(jsonResponse(positionsBody([])));
    const { service, queryClient } = setup();
    const otherKey = buildOpenPositionsQueryKey(OTHER_ADDRESS);

    await queryClient.query({ queryKey: otherKey, staleTime: 0 });
    await service.invalidateQueries(
      getSocialOpenPositionsCacheFilter(LINKED_ADDRESS),
    );
    await queryClient.query({ queryKey: otherKey, staleTime: 0 });

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('leaves the cached closed positions of the trader alone', async () => {
    mockFetch.mockResolvedValue(jsonResponse(positionsBody([])));
    const { service, queryClient } = setup();
    const closedKey = [
      'SocialService:fetchClosedPositions',
      { addressOrId: LINKED_ADDRESS, sort: 'latest', limit: 100 },
    ];

    await queryClient.query({ queryKey: closedKey, staleTime: 0 });
    await service.invalidateQueries(
      getSocialOpenPositionsCacheFilter(LINKED_ADDRESS),
    );
    await queryClient.query({ queryKey: closedKey, staleTime: 0 });

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
