import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import type { Trade } from '@metamask/social-controllers';
import type { CaipChainId } from '@metamask/utils';
import { selectIsChartSocialMarkersAvailable } from '../../../../selectors/featureFlagController/chartSocialMarkers';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { useFeedChains } from '../../SocialFeed/data/supportedNetworks';
import { useFollowingTokenPositions } from './useFollowingTokenPositions';
import { useResolvedAvatarMarkers } from './useResolvedAvatarMarkers';
import { useFollowingTokenCandleAvatarMarkers } from './useFollowingTokenCandleAvatarMarkers';
import {
  DEFAULT_MAX_AVATAR_IMAGES,
  LOW_HARDWARE_MAX_AVATAR_IMAGES,
  LOW_HARDWARE_MAX_PAGES,
  MAX_FOLLOWING_POSITIONS_PAGES,
} from './constants';
import type {
  FollowingPositionItem,
  FollowingTokenPositionsResponse,
} from './types';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(),
}));
jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));
jest.mock('../../SocialFeed/data/supportedNetworks', () => ({
  useFeedChains: jest.fn(),
}));
jest.mock('./useFollowingTokenPositions', () => ({
  useFollowingTokenPositions: jest.fn(),
}));
jest.mock('./useResolvedAvatarMarkers', () => ({
  useResolvedAvatarMarkers: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockGetHardwareTier = jest.mocked(getHardwareTier);
const mockUseNetworkTier = jest.mocked(useNetworkTier);
const mockUseFeedChains = jest.mocked(useFeedChains);
const mockUseFollowingTokenPositions = jest.mocked(useFollowingTokenPositions);
const mockUseResolvedAvatarMarkers = jest.mocked(useResolvedAvatarMarkers);

const ETH_ASSET = 'eip155:1/erc20:0x6982508145454ce325ddbe47a25d4ec3d2311933';
const UNSUPPORTED_ASSET =
  'eip155:250/erc20:0x6982508145454ce325ddbe47a25d4ec3d2311933';
const SUPPORTED_CHAINS: readonly CaipChainId[] = ['eip155:1', 'eip155:8453'];
const AVATAR_URL = 'https://cdn.example/alice.png';
const AVATAR_DATA = 'data:image/png;base64,QQ==';

const trade: Trade = {
  intent: 'enter',
  direction: 'buy',
  tokenAmount: 1,
  usdCost: 100,
  timestamp: 1_700_000_000_000,
  transactionHash: '0xabc',
};

const position = {
  positionId: 'p1',
  trades: [trade],
  actor: {
    profileId: 'alice',
    address: '0xalice',
    name: 'Alice',
    imageUrl: AVATAR_URL,
  },
} as unknown as FollowingPositionItem;

const RESPONSE: FollowingTokenPositionsResponse = {
  items: [position],
  pagination: { hasMore: false },
};

const setSelectors = ({
  flag = true,
  unlocked = true,
}: { flag?: boolean; unlocked?: boolean } = {}): void => {
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectIsChartSocialMarkersAvailable) return flag;
    if (selector === selectIsUnlocked) return unlocked;
    return undefined;
  });
};

describe('useFollowingTokenCandleAvatarMarkers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setSelectors();
    mockGetHardwareTier.mockReturnValue(null);
    mockUseNetworkTier.mockReturnValue(null);
    mockUseFeedChains.mockReturnValue(SUPPORTED_CHAINS);
    mockUseFollowingTokenPositions.mockReturnValue({
      data: RESPONSE,
      isLoading: false,
      isFetching: false,
      error: null,
    });
    mockUseResolvedAvatarMarkers.mockImplementation((markers) => ({
      markers,
      avatars: { [AVATAR_URL]: AVATAR_DATA },
    }));
  });

  it('maps positions into markers, an avatar table and a byId lookup', () => {
    const { result } = renderHook(() =>
      useFollowingTokenCandleAvatarMarkers(ETH_ASSET),
    );

    expect(result.current.markers).toHaveLength(1);
    const [marker] = result.current.markers;
    expect(marker).toMatchObject({
      intent: 'enter',
      avatarUrl: AVATAR_URL,
      traderName: 'Alice',
    });
    expect(result.current.avatars).toEqual({ [AVATAR_URL]: AVATAR_DATA });
    expect(result.current.byId[marker.id].actor.profileId).toBe('alice');
  });

  it('uses the default device policy when both tiers are unknown', () => {
    renderHook(() => useFollowingTokenCandleAvatarMarkers(ETH_ASSET));

    expect(mockUseFollowingTokenPositions).toHaveBeenCalledWith(ETH_ASSET, {
      enabled: true,
      canFetch: true,
      maxPages: MAX_FOLLOWING_POSITIONS_PAGES,
    });
    expect(mockUseResolvedAvatarMarkers).toHaveBeenCalledWith(
      expect.any(Array),
      { maxImages: DEFAULT_MAX_AVATAR_IMAGES, allowDownloads: true },
    );
  });

  it.each([
    ['the flag is off', { flag: false }, ETH_ASSET, true],
    ['the candle chart is hidden', {}, ETH_ASSET, false],
    ['the asset chain is unsupported', {}, UNSUPPORTED_ASSET, true],
  ])(
    'disables the query and returns no markers when %s',
    (_label, selectors, assetId, enabled) => {
      setSelectors(selectors);

      const { result } = renderHook(() =>
        useFollowingTokenCandleAvatarMarkers(assetId, { enabled }),
      );

      expect(mockUseFollowingTokenPositions).toHaveBeenCalledWith(
        assetId,
        expect.objectContaining({ enabled: false }),
      );
      expect(result.current.markers).toEqual([]);
      expect(result.current.byId).toEqual({});
    },
  );

  it('does not load supported chains while the candle chart is hidden', () => {
    renderHook(() =>
      useFollowingTokenCandleAvatarMarkers(ETH_ASSET, { enabled: false }),
    );

    expect(mockUseFeedChains).toHaveBeenCalledWith(false);
  });

  it('sends no request and downloads no avatars while offline', () => {
    mockUseNetworkTier.mockReturnValue('NONE');

    renderHook(() => useFollowingTokenCandleAvatarMarkers(ETH_ASSET));

    expect(mockUseFollowingTokenPositions).toHaveBeenCalledWith(
      ETH_ASSET,
      expect.objectContaining({ canFetch: false }),
    );
    expect(mockUseResolvedAvatarMarkers).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ allowDownloads: false }),
    );
  });

  it('loads page 1 only with initials on slow cellular', () => {
    mockUseNetworkTier.mockReturnValue('SLOW_CELLULAR');

    renderHook(() => useFollowingTokenCandleAvatarMarkers(ETH_ASSET));

    expect(mockUseFollowingTokenPositions).toHaveBeenCalledWith(ETH_ASSET, {
      enabled: true,
      canFetch: true,
      maxPages: 1,
    });
    expect(mockUseResolvedAvatarMarkers).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ allowDownloads: false }),
    );
  });

  it('caps pages and avatars on LOW hardware', () => {
    mockGetHardwareTier.mockReturnValue('LOW');
    mockUseNetworkTier.mockReturnValue('WIFI');

    renderHook(() => useFollowingTokenCandleAvatarMarkers(ETH_ASSET));

    expect(mockUseFollowingTokenPositions).toHaveBeenCalledWith(ETH_ASSET, {
      enabled: true,
      canFetch: true,
      maxPages: LOW_HARDWARE_MAX_PAGES,
    });
    expect(mockUseResolvedAvatarMarkers).toHaveBeenCalledWith(
      expect.any(Array),
      { maxImages: LOW_HARDWARE_MAX_AVATAR_IMAGES, allowDownloads: true },
    );
  });
});
