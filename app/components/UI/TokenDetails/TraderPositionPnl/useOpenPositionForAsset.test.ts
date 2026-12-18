import {
  act,
  renderHook,
  waitFor,
  type RenderHookResult,
} from '@testing-library/react-native';
import { queryClient, request, wrapper } from './__mocks__/positionQuery.mock';
import { useIsFocused } from '@react-navigation/native';
import {
  FEED_CAIP2_CHAINS,
  openPositionForAssetOptions,
  type OpenPositionPnl,
} from '#app/core/Social';
import { resetSocialSession, jsonResponse } from '#app/core/Social/testUtils';
import { useFeedChains } from '../../SocialFeed/data/supportedNetworks';
import {
  useOpenPositionForAsset,
  type UseOpenPositionForAssetResult,
} from './useOpenPositionForAsset';
import { TRADER_POSITION_POLL_INTERVAL_MS } from './useTraderPosition';

jest.mock('../../SocialFeed/data/supportedNetworks', () => ({
  useFeedChains: jest.fn(),
}));

const wallet = `0x${'ab'.repeat(20)}`;
const otherWallet = `0x${'cd'.repeat(20)}`;
const assetId = 'eip155:1/slip44:60';
const polygonAsset = 'eip155:137/slip44:60';
const readyPnl: OpenPositionPnl = {
  pnlStatus: 'ready',
  positionAmount: 1,
  isOpen: true,
  boughtUsd: 10,
  soldUsd: 0,
  realizedPnl: 0,
  costBasis: 10,
  currentValueUSD: 12,
  pnlValueUsd: 2,
  pnlPercent: 20,
};

const renderPosition = (
  fallback?: string,
): RenderHookResult<UseOpenPositionForAssetResult, unknown> =>
  renderHook(() => useOpenPositionForAsset(wallet, assetId, fallback), {
    wrapper,
  });

describe('useOpenPositionForAsset', () => {
  beforeEach(() => {
    jest.mocked(useFeedChains).mockReturnValue(FEED_CAIP2_CHAINS);
  });

  it.each([
    [undefined, assetId],
    [wallet, undefined],
    [wallet, polygonAsset],
    ['bc1qexample', 'bip122:000000000019d6689c085ae165831e93/slip44:0'],
  ] as const)(
    'skips unavailable wallet/asset pair %s %s',
    async (address, token) => {
      const { result } = renderHook(
        () => useOpenPositionForAsset(address, token),
        { wrapper },
      );

      await act(async () => result.current.refetch());

      expect(request).not.toHaveBeenCalled();
      expect(result.current.isLoading).toBe(false);
    },
  );

  it('requires a ready session for network discovery and PnL', async () => {
    resetSocialSession();

    const { result } = renderPosition();
    await act(async () => result.current.refetch());

    expect(useFeedChains).toHaveBeenCalledWith(false);
    expect(request).not.toHaveBeenCalled();
  });

  it('stops fetching when the network leaves the supported list', async () => {
    jest.mocked(useFeedChains).mockReturnValue(['eip155:137']);
    request.mockResolvedValue(jsonResponse(readyPnl));
    const { result, rerender } = renderHook(
      () => useOpenPositionForAsset(wallet, polygonAsset),
      { wrapper },
    );
    await waitFor(() => expect(result.current.position).toEqual(readyPnl));

    jest.mocked(useFeedChains).mockReturnValue(['eip155:8453']);
    rerender({});
    await act(async () =>
      jest.advanceTimersByTimeAsync(TRADER_POSITION_POLL_INTERVAL_MS),
    );

    expect(result.current.position).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('encodes a served perp asset without changing the symbol case', async () => {
    request.mockResolvedValue(jsonResponse(readyPnl));

    const { result } = renderHook(
      () => useOpenPositionForAsset(wallet, 'eip155:999/perp:kPEPE'),
      { wrapper },
    );

    await waitFor(() => expect(result.current.position).toEqual(readyPnl));
    expect(request).toHaveBeenCalledWith(
      expect.stringContaining(
        `/api/v2/traders/${wallet}/eip155%3A999%2Fperp%3AkPEPE/open`,
      ),
      expect.anything(),
    );
  });

  it('keeps unpriced in-progress PnL on the same wallet and polls until ready while focused', async () => {
    const pending: OpenPositionPnl = {
      pnlStatus: 'in-progress',
      isOpen: false,
      positionAmount: 0,
      boughtUsd: 0,
      soldUsd: 0,
      realizedPnl: 0,
      costBasis: 0,
    };
    request
      .mockResolvedValueOnce(jsonResponse(pending))
      .mockResolvedValueOnce(jsonResponse(readyPnl));
    const { result, rerender } = renderPosition(otherWallet);
    await waitFor(() =>
      expect(result.current.position).toEqual({
        ...pending,
        pnlPercent: null,
        pnlValueUsd: null,
        currentValueUSD: null,
      }),
    );

    await act(async () =>
      jest.advanceTimersByTimeAsync(TRADER_POSITION_POLL_INTERVAL_MS),
    );
    await waitFor(() => expect(result.current.position).toEqual(readyPnl));
    jest.mocked(useIsFocused).mockReturnValue(false);
    rerender({});
    await act(async () =>
      jest.advanceTimersByTimeAsync(TRADER_POSITION_POLL_INTERVAL_MS),
    );

    expect(result.current.sharePosition).toBeNull();
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][0]).toContain(`/traders/${wallet}/`);
  });

  it.each([403, 404])(
    'treats HTTP %i as absence without retrying the same wallet',
    async (status) => {
      request.mockResolvedValue(jsonResponse(null, status));

      const { result } = renderPosition(wallet);

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.position).toBeNull();
      expect(result.current.error).toBeNull();
      expect(request).toHaveBeenCalledTimes(1);
    },
  );

  it.each([403, 404])(
    'looks up a separate wallet after HTTP %i under its own key',
    async (status) => {
      request
        .mockResolvedValueOnce(jsonResponse(null, status))
        .mockResolvedValueOnce(jsonResponse(readyPnl));
      const readWallet = (
        walletAddress: string,
      ): OpenPositionPnl | null | undefined =>
        queryClient.getQueryData(
          openPositionForAssetOptions({ walletAddress, assetId }).queryKey,
        );

      const { result } = renderPosition(otherWallet);

      await waitFor(() => expect(result.current.position).toEqual(readyPnl));
      expect(request).toHaveBeenCalledTimes(2);
      expect(request.mock.calls[0][0]).toContain(`/traders/${wallet}/`);
      expect(request.mock.calls[1][0]).toContain(`/traders/${otherWallet}/`);
      expect(readWallet(wallet)).toBeNull();
      expect(readWallet(otherWallet)).toEqual(readyPnl);
    },
  );

  it.each([401, 404])(
    'distinguishes a fallback HTTP %i from a successful lookup',
    async (status) => {
      request
        .mockResolvedValueOnce(jsonResponse(null, 403))
        .mockResolvedValueOnce(jsonResponse(null, status));

      const { result } = renderPosition(otherWallet);

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.position).toBeNull();
      expect(result.current.error).toEqual(
        status === 401 ? expect.any(String) : null,
      );
      expect(request).toHaveBeenCalledTimes(2);
    },
  );

  it('refreshes the fallback only while the primary wallet has no position', async () => {
    const next = { ...readyPnl, currentValueUSD: 15 };
    request
      .mockResolvedValueOnce(jsonResponse(null, 404))
      .mockResolvedValueOnce(jsonResponse(readyPnl))
      .mockResolvedValueOnce(jsonResponse(null, 404))
      .mockResolvedValueOnce(jsonResponse(next))
      .mockResolvedValueOnce(jsonResponse(readyPnl));
    const { result } = renderPosition(otherWallet);
    await waitFor(() => expect(result.current.position).toEqual(readyPnl));

    await act(async () => result.current.refetch());
    await waitFor(() => expect(result.current.position).toEqual(next));
    await act(async () => result.current.refetch());

    await waitFor(() => expect(result.current.position).toEqual(readyPnl));
    expect(request).toHaveBeenCalledTimes(5);
    expect(request.mock.calls[4][0]).toContain(`/traders/${wallet}/`);
  });

  it('surfaces malformed PnL without trying another wallet', async () => {
    request.mockResolvedValue(jsonResponse({ ...readyPnl, costBasis: null }));

    const { result } = renderPosition(otherWallet);

    await waitFor(() =>
      expect(result.current.error).toBe('Malformed Social position PnL'),
    );
    expect(result.current.position).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });
});
