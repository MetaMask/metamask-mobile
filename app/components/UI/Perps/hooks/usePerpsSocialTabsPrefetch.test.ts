import { renderHook } from '@testing-library/react-native';
import type { CaipAssetType } from '@metamask/utils';
import { useSelector } from 'react-redux';
import { useQueryClient } from '@tanstack/react-query';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import {
  selectSocialLeaderboardEnabled,
  selectSocialLeaderboardPerpsEnabled,
} from '../../../../selectors/featureFlagController/socialLeaderboard';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { usePerpsSocialTabsPrefetch } from './usePerpsSocialTabsPrefetch';

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));
jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(),
}));
jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: jest.fn() }));
jest.mock('../../SocialFeed/data/socialFeedQueries', () => ({
  FEED_PAGE_LIMIT: 30,
  buildSocialFeedQueryKey: jest.fn(() => ['feed-key']),
  fetchSocialFeedPage: jest.fn(),
  getSocialFeedNextPageParam: jest.fn(),
}));
jest.mock(
  '../../TokenDetails/components/tabs/holders/tokenHoldersQueries',
  () => ({
    buildTokenHoldersQueryKey: jest.fn(() => ['holders-key']),
    fetchTokenHoldersPage: jest.fn(),
    getTokenHoldersNextPageParam: jest.fn(),
  }),
);

const FEED_ASSET_IDS = [
  'eip155:999/slip44:BTC',
] as const satisfies readonly CaipAssetType[];

describe('usePerpsSocialTabsPrefetch', () => {
  const infiniteQuery = jest.fn();
  const setQueryDefaults = jest.fn();
  const cancelQueries = jest.fn();
  let flags: Map<unknown, boolean>;

  const run = (
    overrides: Partial<Parameters<typeof usePerpsSocialTabsPrefetch>[0]> = {},
  ) =>
    renderHook(() =>
      usePerpsSocialTabsPrefetch({
        symbol: 'BTC',
        feedAssetIds: FEED_ASSET_IDS,
        enabled: true,
        ...overrides,
      }),
    );

  beforeEach(() => {
    jest.clearAllMocks();
    (useNetworkTier as jest.Mock).mockReturnValue(null);
    (getHardwareTier as jest.Mock).mockReturnValue(null);
    infiniteQuery.mockResolvedValue(undefined);
    cancelQueries.mockResolvedValue(undefined);
    (useQueryClient as jest.Mock).mockReturnValue({
      infiniteQuery,
      setQueryDefaults,
      cancelQueries,
    });
    flags = new Map<unknown, boolean>([
      [selectIsUnlocked, true],
      [selectSocialLeaderboardEnabled, true],
      [selectSocialLeaderboardPerpsEnabled, true],
    ]);
    (useSelector as jest.Mock).mockImplementation((selector: unknown) =>
      flags.get(selector),
    );
  });

  it('prefetches the first page of the feed and holders', () => {
    run();

    expect(infiniteQuery).toHaveBeenCalledTimes(2);
    expect(infiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({ pages: 1, retry: false }),
    );
    expect(setQueryDefaults).toHaveBeenCalledTimes(2);
    expect(setQueryDefaults).toHaveBeenCalledWith(expect.anything(), {
      staleTime: 60000,
    });
  });

  it.each([
    ['LOW hardware', 'LOW', null],
    ['no network', null, 'NONE'],
    ['slow cellular', null, 'SLOW_CELLULAR'],
  ])('does nothing on %s', (_label, hardwareTier, networkTier) => {
    (getHardwareTier as jest.Mock).mockReturnValue(hardwareTier);
    (useNetworkTier as jest.Mock).mockReturnValue(networkTier);

    run();

    expect(infiniteQuery).not.toHaveBeenCalled();
  });

  it('does nothing when disabled', () => {
    run({ enabled: false });

    expect(infiniteQuery).not.toHaveBeenCalled();
  });

  it('does nothing while the wallet is locked', () => {
    flags.set(selectIsUnlocked, false);

    run();

    expect(infiniteQuery).not.toHaveBeenCalled();
  });

  it('prefetches only the feed when the holders flags are off', () => {
    flags.set(selectSocialLeaderboardPerpsEnabled, false);

    run();

    expect(infiniteQuery).toHaveBeenCalledTimes(1);
    expect(infiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['feed-key'] }),
    );
  });

  it('prefetches only holders when the market has no feed', () => {
    run({ feedAssetIds: null });

    expect(infiniteQuery).toHaveBeenCalledTimes(1);
    expect(infiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['holders-key'] }),
    );
  });

  it('ignores a failed prefetch', () => {
    infiniteQuery.mockRejectedValue(new Error('network'));

    expect(() => run()).not.toThrow();
  });

  it('cancels the in-flight prefetches on unmount', () => {
    const { unmount } = run();

    unmount();

    expect(cancelQueries).toHaveBeenCalledWith({ queryKey: ['feed-key'] });
    expect(cancelQueries).toHaveBeenCalledWith({ queryKey: ['holders-key'] });
  });
});
