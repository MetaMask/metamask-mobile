import { act, renderHook } from '@testing-library/react-native';
import {
  traderProfileOptions,
  type TraderProfileResponse,
} from '#app/core/Social';
import {
  clearSocialTestSession,
  setupSocialTestSession,
  SocialHttpError,
} from '#app/core/Social/testUtils';
import { ALL_CHAINS } from '../../../Views/shared/top-traders-constants';
import type { RankedTrader } from '../types';
import { useLeaderboardViewerRow } from './useLeaderboardViewerRow';

const mockUseQuery = jest.fn();
const mockInvalidateQueries = jest.fn();
let mockProfile: {
  profileId: string;
  displayName: string;
  handle: string;
  linkedAccountAddress?: string;
} | null = null;

jest.mock('../../../Views/SocialLeaderboard/MyProfileView/hooks', () => ({
  useMyProfile: () => ({ profile: mockProfile }),
}));

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (options: unknown) => mockUseQuery(options),
  useQueryClient: () => ({ invalidateQueries: mockInvalidateQueries }),
}));

jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: { context: {} },
}));
jest.mock('#app/core/ReactQueryService', () => ({
  __esModule: true,
  default: {
    queryClient: {
      cancelQueries: jest.fn().mockResolvedValue(undefined),
      removeQueries: jest.fn(),
    },
  },
}));

const trader = (overrides: Partial<RankedTrader>): RankedTrader => ({
  id: 'trader',
  address: '0x0000000000000000000000000000000000000001',
  rank: 1,
  overallRank: 1,
  username: 'listed',
  percentageChange: 2.4,
  pnlValue: 10,
  pnl30d: 10,
  winRatePercent: null,
  pnlPerChain: {},
  followerCount: 3,
  isFollowing: false,
  displayMetric: { label: '+$10.00', isPositive: true },
  ...overrides,
});

const liveProfile = (): TraderProfileResponse => ({
  profile: {
    profileId: 'viewer',
    address: '0xabc',
    allAddresses: ['0xabc'],
    name: 'live-name',
    imageUrl: 'foxicon://agent/background1',
  },
  stats: { pnl7d: -0.59, roiPercent7d: -2.4 },
  perChainBreakdown: {
    perChainPnl: {},
    perChainRoi: {},
    perChainVolume: {},
  },
  socialHandles: {},
  followerCount: 7,
  followingCount: 0,
  copytradedAllTime: { count: 0, volumeUSD: 0, distinctActors: 0 },
});

const scope = { timeframe: '7d' as const, chains: ALL_CHAINS };

const queryResult = (overrides: Record<string, unknown> = {}) => ({
  data: undefined,
  error: null,
  isLoading: false,
  ...overrides,
});

const disabledProfileQuery = {
  enabled: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

const enabledProfileQuery = {
  enabled: true,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

describe('useLeaderboardViewerRow', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await setupSocialTestSession('viewer');
    mockProfile = null;
    mockInvalidateQueries.mockResolvedValue(undefined);
    mockUseQuery.mockReturnValue(queryResult());
  });
  afterEach(clearSocialTestSession);

  it('returns the matched row and does not fetch a profile', () => {
    mockProfile = {
      profileId: 'viewer',
      displayName: 'Wen',
      handle: 'wen',
      linkedAccountAddress: '0xabc',
    };
    const listed = trader({ id: 'viewer', username: 'Wen', rank: 43 });

    const { result } = renderHook(() =>
      useLeaderboardViewerRow([listed], 'pnl', true, scope),
    );

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining(disabledProfileQuery),
    );
    expect(result.current.viewerRow).toEqual({
      trader: listed,
      hideRank: false,
      omitPercentage: false,
    });
    expect(result.current.rowsWithoutViewer).toEqual([]);
  });

  it('returns null while the off-page profile is in flight', () => {
    mockProfile = { profileId: 'viewer', displayName: 'Wen', handle: 'wen' };
    mockUseQuery.mockReturnValue(queryResult({ isLoading: true }));

    const { result } = renderHook(() =>
      useLeaderboardViewerRow([trader({ id: 'other' })], 'pnl', true, scope),
    );

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        ...enabledProfileQuery,
        queryKey: traderProfileOptions('viewer').queryKey,
      }),
    );
    expect(result.current.viewerRow).toBeNull();
    expect(result.current.rowsWithoutViewer).toHaveLength(1);
  });

  it('returns null when access to the off-page profile is denied', () => {
    mockProfile = { profileId: 'viewer', displayName: 'Wen', handle: 'wen' };
    mockUseQuery.mockReturnValue(
      queryResult({ error: new SocialHttpError(403), data: liveProfile() }),
    );

    const { result } = renderHook(() =>
      useLeaderboardViewerRow([trader({ id: 'other' })], 'pnl', true, scope),
    );

    expect(result.current.viewerRow).toBeNull();
  });

  it('builds the off-page card from the trader profile', () => {
    mockProfile = { profileId: 'viewer', displayName: 'Wen', handle: 'wen' };
    mockUseQuery.mockReturnValue(queryResult({ data: liveProfile() }));

    const { result } = renderHook(() =>
      useLeaderboardViewerRow([trader({ id: 'other' })], 'pnl', true, scope),
    );

    expect(result.current.viewerRow?.hideRank).toBe(true);
    expect(result.current.viewerRow?.trader.pnlValue).toBe(-0.59);
    expect(result.current.viewerRow?.trader.percentageChange).toBe(-2.4);
    expect(result.current.viewerRow?.trader.followerCount).toBe(7);
    expect(result.current.viewerRow?.trader.avatarUri).toBe(
      'foxicon://agent/background1',
    );
    expect(result.current.viewerRow?.trader.username).toBe('wen');
  });

  it('does not fetch the profile while the wallet is locked', () => {
    clearSocialTestSession();
    mockProfile = { profileId: 'viewer', displayName: 'Wen', handle: 'wen' };

    const { result } = renderHook(() =>
      useLeaderboardViewerRow([trader({ id: 'other' })], 'pnl', true, scope),
    );

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining(disabledProfileQuery),
    );
    expect(result.current.viewerRow).toBeNull();
  });

  it('refetches the off-page profile and skips the refetch when it is inactive', async () => {
    mockProfile = { profileId: 'viewer', displayName: 'Wen', handle: 'wen' };
    mockUseQuery.mockReturnValue(queryResult({ data: liveProfile() }));

    const { result } = renderHook(() =>
      useLeaderboardViewerRow([trader({ id: 'other' })], 'pnl', true, scope),
    );

    await result.current.refreshViewerProfile();

    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: traderProfileOptions('viewer').queryKey,
      exact: true,
    });

    act(() => clearSocialTestSession());
    await result.current.refreshViewerProfile();

    expect(mockInvalidateQueries).toHaveBeenCalledTimes(1);
  });

  it('returns null when the viewer row is disabled', () => {
    mockProfile = { profileId: 'viewer', displayName: 'Wen', handle: 'wen' };

    const { result } = renderHook(() =>
      useLeaderboardViewerRow([trader({ id: 'other' })], 'pnl', false, scope),
    );

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining(disabledProfileQuery),
    );
    expect(result.current.viewerRow).toBeNull();
  });
});
