import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { useFeedChains } from '../../SocialFeed/data/supportedNetworks';
import { useFollowingTokenPositions } from './useFollowingTokenPositions';
import { useFollowedTokenPositions } from './useFollowedTokenPositions';
import {
  LOW_HARDWARE_MAX_PAGES,
  MAX_FOLLOWING_POSITIONS_PAGES,
} from './constants';
import type { FollowingTokenPositionsResponse } from './types';
import type { CaipChainId } from '@metamask/utils';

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

const mockUseSelector = jest.mocked(useSelector);
const mockGetHardwareTier = jest.mocked(getHardwareTier);
const mockUseNetworkTier = jest.mocked(useNetworkTier);
const mockUseFeedChains = jest.mocked(useFeedChains);
const mockUseFollowingTokenPositions = jest.mocked(useFollowingTokenPositions);

const ETH_ASSET = 'eip155:1/erc20:0x6982508145454ce325ddbe47a25d4ec3d2311933';
const UNSUPPORTED_ASSET =
  'eip155:250/erc20:0x6982508145454ce325ddbe47a25d4ec3d2311933';
const SUPPORTED_CHAINS: readonly CaipChainId[] = ['eip155:1'];

const RESPONSE: FollowingTokenPositionsResponse = {
  items: [],
  pagination: { hasMore: false },
};

const setUnlocked = (unlocked: boolean): void => {
  mockUseSelector.mockImplementation((selector) =>
    selector === selectIsUnlocked ? unlocked : undefined,
  );
};

describe('useFollowedTokenPositions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setUnlocked(true);
    mockGetHardwareTier.mockReturnValue(null);
    mockUseNetworkTier.mockReturnValue(null);
    mockUseFeedChains.mockReturnValue(SUPPORTED_CHAINS);
    mockUseFollowingTokenPositions.mockReturnValue({
      data: RESPONSE,
      isLoading: false,
      isFetching: false,
      error: null,
    });
  });

  it('returns the followed positions and marks them enabled on a served chain', () => {
    const { result } = renderHook(() => useFollowedTokenPositions(ETH_ASSET));

    expect(result.current.isEnabled).toBe(true);
    expect(result.current.data).toBe(RESPONSE);
  });

  it('keeps the positions query disabled when the caller disables it', () => {
    renderHook(() => useFollowedTokenPositions(ETH_ASSET, { enabled: false }));

    expect(mockUseFollowingTokenPositions).toHaveBeenCalledWith(ETH_ASSET, {
      enabled: false,
      canFetch: true,
      maxPages: MAX_FOLLOWING_POSITIONS_PAGES,
    });
  });

  it('keeps the positions query disabled for a chain social-api does not serve', () => {
    const { result } = renderHook(() =>
      useFollowedTokenPositions(UNSUPPORTED_ASSET),
    );

    expect(result.current.isEnabled).toBe(false);
    expect(mockUseFollowingTokenPositions).toHaveBeenCalledWith(
      UNSUPPORTED_ASSET,
      expect.objectContaining({ enabled: false }),
    );
  });

  it('keeps the positions query disabled while the wallet is locked', () => {
    setUnlocked(false);
    mockUseFeedChains.mockImplementation((enabled) =>
      enabled ? SUPPORTED_CHAINS : [],
    );

    const { result } = renderHook(() => useFollowedTokenPositions(ETH_ASSET));

    expect(result.current.isEnabled).toBe(false);
    expect(mockUseFollowingTokenPositions).toHaveBeenCalledWith(
      ETH_ASSET,
      expect.objectContaining({ enabled: false }),
    );
  });

  it('caps the background pager at the low-hardware page limit on a LOW device', () => {
    mockGetHardwareTier.mockReturnValue('LOW');

    renderHook(() => useFollowedTokenPositions(ETH_ASSET));

    expect(mockUseFollowingTokenPositions).toHaveBeenCalledWith(
      ETH_ASSET,
      expect.objectContaining({ maxPages: LOW_HARDWARE_MAX_PAGES }),
    );
  });
});
