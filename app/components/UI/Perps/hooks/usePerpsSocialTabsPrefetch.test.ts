import { renderHook } from '@testing-library/react-native';
import type { CaipAssetType } from '@metamask/utils';
import { useSelector } from 'react-redux';
import { useQueryClient } from '@tanstack/react-query';
import { tokenHoldersOptions } from '#app/core/Social';
import { cachePolicy } from '#app/core/Social/testUtils';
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
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: jest.fn(),
}));
const mockScope = { generation: 1, profileId: 'viewer', ready: true } as const;
let mockActive = true;
jest.mock('#app/core/Social', () => ({
  ...jest.requireActual('#app/core/Social'),
  useSocialScope: () => mockScope,
  useSocialRealtimeActive: () => mockActive,
}));

const FEED_ASSET_IDS = [
  'eip155:999/perp:BTC',
] as const satisfies readonly CaipAssetType[];

describe('usePerpsSocialTabsPrefetch', () => {
  const infiniteQuery = jest.fn();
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
    mockActive = true;
    (useNetworkTier as jest.Mock).mockReturnValue(null);
    (getHardwareTier as jest.Mock).mockReturnValue(null);
    infiniteQuery.mockResolvedValue(undefined);
    (useQueryClient as jest.Mock).mockReturnValue({
      infiniteQuery,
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
      expect.objectContaining({
        queryKey: tokenHoldersOptions(FEED_ASSET_IDS[0], mockScope).queryKey,
        pages: 1,
        ...cachePolicy.holders,
      }),
    );
  });

  it('skips passive prefetch without an active Social session', () => {
    mockActive = false;

    run();

    expect(infiniteQuery).not.toHaveBeenCalled();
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
      expect.objectContaining({
        queryKey: [
          'social',
          mockScope.generation,
          mockScope.profileId,
          'feed',
          'fetchFeed',
          {
            scope: 'all',
            assetIds: FEED_ASSET_IDS,
            chains: ['eip155:999'],
            limit: 30,
          },
          'infinite',
        ],
      }),
    );
  });

  it('prefetches only holders when the market has no feed', () => {
    run({ feedAssetIds: null });

    expect(infiniteQuery).toHaveBeenCalledTimes(1);
    expect(infiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: tokenHoldersOptions(FEED_ASSET_IDS[0], mockScope).queryKey,
      }),
    );
  });

  it('ignores a failed prefetch', () => {
    infiniteQuery.mockRejectedValue(new Error('network'));

    expect(() => run()).not.toThrow();
  });
});
