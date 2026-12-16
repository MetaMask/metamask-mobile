import { renderHook } from '@testing-library/react-native';
import type { CaipAssetType } from '@metamask/utils';
import {
  useFollowedTokenPositions,
  type FollowingPositionItem,
} from '../../../Charts/socialMarkers';
import type { FollowedTokenPositions } from '../../../Charts/socialMarkers/useFollowedTokenPositions';
import {
  FOLLOWED_HOLDER_FACE_LIMIT,
  useFollowedHoldersSummary,
} from './useFollowedHoldersSummary';

jest.mock('../../../Charts/socialMarkers', () => ({
  useFollowedTokenPositions: jest.fn(),
}));

const mockUseFollowedTokenPositions = jest.mocked(useFollowedTokenPositions);

const ETH_ASSET =
  'eip155:1/erc20:0x6982508145454ce325ddbe47a25d4ec3d2311933' as CaipAssetType;
const NATIVE_ASSET = 'eip155:1/slip44:60' as CaipAssetType;

const buildItem = (
  profileId: string,
  imageUrl?: string | null,
): FollowingPositionItem =>
  ({
    actor: { profileId, address: `0x${profileId}`, name: profileId, imageUrl },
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

describe('useFollowedHoldersSummary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseFollowedTokenPositions.mockReturnValue(followedState());
  });

  it('is hidden when no followed trader holds the token', () => {
    const { result } = renderHook(() =>
      useFollowedHoldersSummary(ETH_ASSET, true),
    );

    expect(result.current).toEqual({
      count: 0,
      avatarUrls: [],
      isVisible: false,
    });
  });

  it('counts the followed holders and shows the first faces only', () => {
    const items = [
      buildItem('a', 'https://img/a.png'),
      buildItem('b', 'https://img/b.png'),
      buildItem('c', 'https://img/c.png'),
      buildItem('d', 'https://img/d.png'),
    ];
    mockUseFollowedTokenPositions.mockReturnValue(
      followedState({
        data: { items, pagination: { hasMore: false } },
      }),
    );

    const { result } = renderHook(() =>
      useFollowedHoldersSummary(ETH_ASSET, true),
    );

    expect(result.current.count).toBe(4);
    expect(result.current.avatarUrls).toHaveLength(FOLLOWED_HOLDER_FACE_LIMIT);
    expect(result.current.avatarUrls).toEqual([
      'https://img/a.png',
      'https://img/b.png',
      'https://img/c.png',
    ]);
    expect(result.current.isVisible).toBe(true);
  });

  it('skips traders without an avatar when picking faces', () => {
    mockUseFollowedTokenPositions.mockReturnValue(
      followedState({
        data: {
          items: [
            buildItem('a', null),
            buildItem('b', ''),
            buildItem('c', 'https://img/c.png'),
          ],
          pagination: { hasMore: false },
        },
      }),
    );

    const { result } = renderHook(() =>
      useFollowedHoldersSummary(ETH_ASSET, true),
    );

    expect(result.current.count).toBe(3);
    expect(result.current.avatarUrls).toEqual(['https://img/c.png']);
  });

  it('is hidden when the followed positions failed to load', () => {
    mockUseFollowedTokenPositions.mockReturnValue(
      followedState({
        data: {
          items: [buildItem('a', 'https://img/a.png')],
          pagination: { hasMore: false },
        },
        error: new Error('boom'),
      }),
    );

    const { result } = renderHook(() =>
      useFollowedHoldersSummary(ETH_ASSET, true),
    );

    expect(result.current.isVisible).toBe(false);
  });

  it('does not query followed positions for a native asset', () => {
    renderHook(() => useFollowedHoldersSummary(NATIVE_ASSET, true));

    expect(mockUseFollowedTokenPositions).toHaveBeenCalledWith(
      'eip155:1/slip44:60',
      {
        enabled: false,
      },
    );
  });

  it('does not query followed positions when the caller disables it', () => {
    renderHook(() => useFollowedHoldersSummary(ETH_ASSET, false));

    expect(mockUseFollowedTokenPositions).toHaveBeenCalledWith(ETH_ASSET, {
      enabled: false,
    });
  });

  it('does not query followed positions without an asset', () => {
    const { result } = renderHook(() => useFollowedHoldersSummary(null, true));

    expect(mockUseFollowedTokenPositions).toHaveBeenCalledWith('', {
      enabled: false,
    });
    expect(result.current.isVisible).toBe(false);
  });
});
