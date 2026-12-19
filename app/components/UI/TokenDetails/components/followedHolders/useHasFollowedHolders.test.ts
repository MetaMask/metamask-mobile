import { renderHook } from '@testing-library/react-native';
import type { CaipAssetType } from '@metamask/utils';
import {
  useFollowedTokenPositions,
  type FollowingPositionItem,
} from '../../../Charts/socialMarkers';
import type { FollowedTokenPositions } from '../../../Charts/socialMarkers/useFollowedTokenPositions';
import { useHasFollowedHolders } from './useHasFollowedHolders';

jest.mock('../../../Charts/socialMarkers', () => ({
  useFollowedTokenPositions: jest.fn(),
}));

const mockUseFollowedTokenPositions = jest.mocked(useFollowedTokenPositions);

const ETH_ASSET =
  'eip155:1/erc20:0x6982508145454ce325ddbe47a25d4ec3d2311933' as CaipAssetType;
const NATIVE_ASSET = 'eip155:1/slip44:60' as CaipAssetType;

const buildItem = (profileId: string): FollowingPositionItem =>
  ({
    actor: { profileId, address: `0x${profileId}`, name: profileId },
  }) as unknown as FollowingPositionItem;

const followedState = (
  overrides: Partial<FollowedTokenPositions> = {},
): FollowedTokenPositions => ({
  data: undefined,
  isLoading: false,
  isFetching: false,
  error: null,
  isEnabled: true,
  canDownloadAvatars: true,
  maxAvatarImages: 10,
  ...overrides,
});

describe('useHasFollowedHolders', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseFollowedTokenPositions.mockReturnValue(followedState());
  });

  it('is false when no followed trader holds the token', () => {
    const { result } = renderHook(() => useHasFollowedHolders(ETH_ASSET, true));

    expect(result.current).toBe(false);
  });

  it('is true when at least one followed trader holds the token', () => {
    mockUseFollowedTokenPositions.mockReturnValue(
      followedState({
        data: {
          items: [buildItem('a'), buildItem('b')],
          pagination: { hasMore: false },
        },
      }),
    );

    const { result } = renderHook(() => useHasFollowedHolders(ETH_ASSET, true));

    expect(result.current).toBe(true);
  });

  it('is false when the followed positions failed to load', () => {
    mockUseFollowedTokenPositions.mockReturnValue(
      followedState({
        data: {
          items: [buildItem('a')],
          pagination: { hasMore: false },
        },
        error: new Error('boom'),
      }),
    );

    const { result } = renderHook(() => useHasFollowedHolders(ETH_ASSET, true));

    expect(result.current).toBe(false);
  });

  it('does not query followed positions for a native asset', () => {
    const { result } = renderHook(() =>
      useHasFollowedHolders(NATIVE_ASSET, true),
    );

    expect(mockUseFollowedTokenPositions).toHaveBeenCalledWith(
      'eip155:1/slip44:60',
      { enabled: false },
    );
    expect(result.current).toBe(false);
  });

  it('does not query followed positions when the caller disables it', () => {
    renderHook(() => useHasFollowedHolders(ETH_ASSET, false));

    expect(mockUseFollowedTokenPositions).toHaveBeenCalledWith(ETH_ASSET, {
      enabled: false,
    });
  });

  it('does not query followed positions without an asset', () => {
    const { result } = renderHook(() => useHasFollowedHolders(null, true));

    expect(mockUseFollowedTokenPositions).toHaveBeenCalledWith('', {
      enabled: false,
    });
    expect(result.current).toBe(false);
  });
});
