import { act, waitFor } from '@testing-library/react-native';
import { createUIQueryClient } from '@metamask/react-data-query';
import Engine from '../../../../../core/Engine';
import { __setMockNetInfo } from '../../../../../__mocks__/@react-native-community/netinfo';
import { COLLECTIBLES_API_SCOPE } from '../../services/clients/collectiblesApiScope';
import { createPackPartnerError } from '../../providers/pack-partner/services/errors';
import type { PackPartnerBuyback } from '../../providers/pack-partner/types/packPartner';
import { MOCK_ACCOUNT } from '../../testUtils/packPartnerFixtures';
import {
  renderHookWithQueryClient,
  type DataHookResult,
} from '../../testUtils/renderPackPartnerHook';
import { useCollectiblesBuybackOffer } from './useCollectiblesBuybackOffer';
import { useCollectiblesBuybackOffers } from './useCollectiblesBuybackOffers';

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      CollectiblesController: {
        checkSales: jest.fn(),
        recoverOperations: jest.fn(),
      },
    },
  },
}));

const GET_BUYBACK_OFFER = 'CollectiblesApiDataService:getBuybackOffer';
const AVAILABLE: PackPartnerBuyback = {
  status: 'available',
  amount: '42500000',
};

const controller = jest.mocked(Engine.context.CollectiblesController);
const mockGetBuybackOffer = jest.fn<Promise<PackPartnerBuyback>, unknown[]>();
const mockCall = jest.fn(
  async (action: string, ...params: unknown[]): Promise<unknown> =>
    action === GET_BUYBACK_OFFER ? mockGetBuybackOffer(...params) : null,
);

/** UI query client reading from a mocked data-service messenger. */
const createQueryClient = (): ReturnType<typeof createUIQueryClient> =>
  createUIQueryClient(
    ['CollectiblesApiDataService'],
    { call: mockCall, subscribe: jest.fn(), unsubscribe: jest.fn() },
    { defaultOptions: { queries: { gcTime: Infinity } } },
  );

const getOfferCalls = (): typeof mockCall.mock.calls =>
  mockCall.mock.calls.filter(([action]) => action === GET_BUYBACK_OFFER);

const renderOffer = (
  params: Partial<Parameters<typeof useCollectiblesBuybackOffer>[0]> = {},
): DataHookResult<ReturnType<typeof useCollectiblesBuybackOffer>> =>
  renderHookWithQueryClient(
    () =>
      useCollectiblesBuybackOffer({
        account: MOCK_ACCOUNT,
        cardId: 'MintA',
        enabled: true,
        ...params,
      }),
    { queryClient: createQueryClient() },
  );

describe('useCollectiblesBuybackOffer', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetBuybackOffer.mockResolvedValue(AVAILABLE);
    controller.checkSales.mockResolvedValue(undefined);
  });

  it('reads the offer of the card from the data service', async () => {
    const { result } = renderOffer();

    await waitFor(() => expect(result.current.offer).toStrictEqual(AVAILABLE));
    expect(mockCall).toHaveBeenCalledWith(
      GET_BUYBACK_OFFER,
      COLLECTIBLES_API_SCOPE,
      'MintA',
    );
    expect(result.current.isChecking).toBe(false);
    expect(result.current.hasFailed).toBe(false);
  });

  it('caches the offer under the environment and cardId key', async () => {
    const { result, queryClient } = renderOffer();

    await waitFor(() => expect(result.current.offer).toBeDefined());
    expect(
      queryClient.getQueryData([
        GET_BUYBACK_OFFER,
        COLLECTIBLES_API_SCOPE,
        'MintA',
      ]),
    ).toStrictEqual(AVAILABLE);
  });

  it('reports checking while the offer is read', async () => {
    mockGetBuybackOffer.mockReturnValue(new Promise(() => undefined));

    const { result } = renderOffer();

    await waitFor(() => expect(result.current.isChecking).toBe(true));
    expect(result.current.offer).toBeUndefined();
    expect(result.current.hasFailed).toBe(false);
  });

  it('reports a failed read without inventing an offer', async () => {
    mockGetBuybackOffer.mockRejectedValue(
      createPackPartnerError({ code: 'NETWORK_ERROR' }),
    );

    const { result } = renderOffer();

    await waitFor(() => expect(result.current.hasFailed).toBe(true));
    expect(result.current.offer).toBeUndefined();
    expect(result.current.isChecking).toBe(false);
  });

  it('reads the offer again on retry', async () => {
    const { result } = renderOffer();
    await waitFor(() => expect(result.current.offer).toBeDefined());
    mockGetBuybackOffer.mockResolvedValue({ status: 'unavailable' });

    await act(async () => {
      await result.current.retry();
    });

    await waitFor(() =>
      expect(result.current.offer).toStrictEqual({ status: 'unavailable' }),
    );
    expect(getOfferCalls()).toHaveLength(2);
    expect(controller.checkSales).not.toHaveBeenCalled();
  });

  it('does not read the offer while a sale of the card is pending', async () => {
    const { result } = renderOffer({ isSalePending: true });

    await act(async () => undefined);

    expect(mockCall).not.toHaveBeenCalled();
    expect(result.current.offer).toBeUndefined();
    expect(result.current.isChecking).toBe(false);
    expect(result.current.hasFailed).toBe(false);
  });

  it('does not report an earlier read failure once a sale of the card is pending', async () => {
    mockGetBuybackOffer.mockRejectedValue(
      createPackPartnerError({ code: 'NETWORK_ERROR' }),
    );
    let isSalePending = false;
    const { result, rerender } = renderHookWithQueryClient(
      () =>
        useCollectiblesBuybackOffer({
          account: MOCK_ACCOUNT,
          cardId: 'MintA',
          enabled: true,
          isSalePending,
        }),
      { queryClient: createQueryClient() },
    );
    await waitFor(() => expect(result.current.hasFailed).toBe(true));

    isSalePending = true;
    rerender({});

    expect(result.current.hasFailed).toBe(false);
    expect(result.current.isChecking).toBe(false);
  });

  it('checks the pending sales of the account on retry, without reading the offer or recovering purchases', async () => {
    const { result } = renderOffer({ isSalePending: true });

    await act(async () => {
      await result.current.retry();
    });

    expect(controller.checkSales).toHaveBeenCalledTimes(1);
    expect(controller.checkSales).toHaveBeenCalledWith({
      address: MOCK_ACCOUNT.address,
    });
    expect(controller.recoverOperations).not.toHaveBeenCalled();
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('reports checking while the pending sale is checked', async () => {
    let resolveCheck: () => void = () => undefined;
    controller.checkSales.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveCheck = resolve;
      }),
    );
    const { result } = renderOffer({ isSalePending: true });

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.retry();
    });

    expect(result.current.isChecking).toBe(true);
    expect(result.current.hasFailed).toBe(false);
    await act(async () => {
      resolveCheck();
      await pending;
    });
    expect(result.current.isChecking).toBe(false);
  });

  it.each<[string, Partial<Parameters<typeof useCollectiblesBuybackOffer>[0]>]>(
    [
      ['the offer is not shown', { enabled: false }],
      ['without an account', { account: undefined }],
      ['without a cardId', { cardId: undefined }],
      [
        'without an account, for a pending sale',
        { account: undefined, isSalePending: true },
      ],
    ],
  )('does nothing when %s', async (_label, params) => {
    const { result } = renderOffer(params);

    await act(async () => {
      await result.current.retry();
    });

    expect(mockCall).not.toHaveBeenCalled();
    expect(controller.checkSales).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({
      offer: undefined,
      isChecking: false,
      hasFailed: false,
    });
  });

  it('does nothing while offline', async () => {
    __setMockNetInfo({ type: 'none', isInternetReachable: false });

    const { result } = renderOffer();

    await act(async () => {
      await result.current.retry();
    });

    expect(mockCall).not.toHaveBeenCalled();
    expect(result.current.hasFailed).toBe(false);
  });
});

describe('useCollectiblesBuybackOffers', () => {
  const MINTS = ['MintA', 'MintB', 'MintC'];

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetBuybackOffer.mockImplementation(async (_environment, cardId) => {
      if (cardId === 'MintA') return AVAILABLE;
      if (cardId === 'MintB') return { status: 'unavailable' };
      throw createPackPartnerError({ code: 'NETWORK_ERROR' });
    });
  });

  it('returns the offers read so far, by cardId, without failed reads', async () => {
    const { result } = renderHookWithQueryClient(
      () => useCollectiblesBuybackOffers(MINTS, true),
      { queryClient: createQueryClient() },
    );

    await waitFor(() =>
      expect(result.current).toStrictEqual({
        MintA: AVAILABLE,
        MintB: { status: 'unavailable' },
      }),
    );
    expect(getOfferCalls().map(([, ...params]) => params)).toStrictEqual(
      MINTS.map((cardId) => [COLLECTIBLES_API_SCOPE, cardId]),
    );
  });

  it('drops the previous offer when its refresh fails', async () => {
    const queryClient = createQueryClient();
    const { result } = renderHookWithQueryClient(
      () => useCollectiblesBuybackOffers(['MintA'], true),
      { queryClient },
    );
    await waitFor(() => expect(result.current.MintA).toStrictEqual(AVAILABLE));
    mockGetBuybackOffer.mockRejectedValueOnce(
      createPackPartnerError({ code: 'NETWORK_ERROR' }),
    );

    await act(async () => {
      await queryClient.refetchQueries({
        queryKey: [GET_BUYBACK_OFFER, COLLECTIBLES_API_SCOPE, 'MintA'],
      });
    });

    await waitFor(() => expect(result.current).toStrictEqual({}));
  });

  it('returns a cached offer stored under the useCollectiblesBuybackOffer key, without reading', async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(
      [GET_BUYBACK_OFFER, COLLECTIBLES_API_SCOPE, 'MintA'],
      AVAILABLE,
    );

    const { result } = renderHookWithQueryClient(
      () => useCollectiblesBuybackOffers(['MintA'], false),
      { queryClient },
    );

    expect(result.current).toStrictEqual({ MintA: AVAILABLE });
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('does not read when disabled', async () => {
    const { result } = renderHookWithQueryClient(
      () => useCollectiblesBuybackOffers(MINTS, false),
      { queryClient: createQueryClient() },
    );

    await act(async () => undefined);

    expect(result.current).toStrictEqual({});
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('does not read while offline', async () => {
    __setMockNetInfo({ type: 'none', isInternetReachable: false });

    const { result } = renderHookWithQueryClient(
      () => useCollectiblesBuybackOffers(MINTS, true),
      { queryClient: createQueryClient() },
    );

    await act(async () => undefined);

    expect(result.current).toStrictEqual({});
    expect(mockCall).not.toHaveBeenCalled();
  });
});
