/* eslint-disable @typescript-eslint/no-deprecated */
import { hashKey, partialMatchKey } from '@tanstack/react-query';
import Routes from '../../../../../constants/navigation/Routes';
import NavigationService from '../../../../NavigationService';
import ReactQueryService from '../../../../ReactQueryService';
import {
  paginatedTraderPositionsOptions,
  positionByIdOptions,
  traderPositionsOptions,
  traderProfileOptions,
} from '#app/core/Social';
import {
  clearSocialTestSession,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import DevLogger from '../../../../SDKConnect/utils/DevLogger';
import { handleSocialTraderPositionUrl } from '../handleSocialTraderPositionUrl';
import { popToSocialTab } from '../../../../../components/Views/SocialLeaderboard/Onboarding/socialLeaderboardOnboardingNavigation';
import { navigateToSocialV1Profile } from '../../../../../components/Views/SocialLeaderboard/navigation/navigateToSocialV1Profile';
import { waitFor } from '@testing-library/react-native';
import { openSocialTraderPreviewIfNotJoined } from '../../../../../components/Views/SocialLeaderboard/TraderPreviewSheet/openSocialTraderPreview';

jest.mock(
  '../../../../../components/Views/SocialLeaderboard/TraderPreviewSheet/openSocialTraderPreview',
  () => ({ openSocialTraderPreviewIfNotJoined: jest.fn(() => false) }),
);

jest.mock('../../../../NavigationService', () => ({
  navigation: {
    navigate: jest.fn(),
  },
}));

jest.mock('../../../../SDKConnect/utils/DevLogger', () => ({
  log: jest.fn(),
}));

jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: { context: {} },
}));
jest.mock('../../../../ReactQueryService', () => ({
  __esModule: true,
  default: {
    queryClient: {
      invalidateQueries: jest.fn(),
      fetchQuery: jest.fn(),
      cancelQueries: jest.fn().mockResolvedValue(undefined),
      removeQueries: jest.fn(),
    },
  },
}));

jest.mock(
  '../../../../../components/Views/SocialLeaderboard/navigation/navigateToSocialV1Profile',
  () => ({ navigateToSocialV1Profile: jest.fn() }),
);

jest.mock('../../../../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: jest.fn(),
  },
}));

jest.mock(
  '../../../../../components/Views/SocialLeaderboard/Onboarding/socialLeaderboardOnboardingNavigation',
  () => ({
    popToSocialTab: jest.fn(),
  }),
);

const mockBuild = jest.fn().mockReturnValue({ event: 'mocked' });
const mockAddProperties = jest.fn().mockReturnValue({ build: mockBuild });
jest.mock('../../../../../util/analytics/AnalyticsEventBuilder', () => ({
  AnalyticsEventBuilder: {
    createEventBuilder: jest.fn().mockReturnValue({
      addProperties: (...args: unknown[]) => mockAddProperties(...args),
      build: (...args: unknown[]) => mockBuild(...args),
    }),
  },
}));

describe('handleSocialTraderPositionUrl', () => {
  const mockNavigate = NavigationService.navigation.navigate as jest.Mock;
  const mockInvalidateQueries = ReactQueryService.queryClient
    .invalidateQueries as jest.Mock;
  const mockQuery = ReactQueryService.queryClient.fetchQuery as jest.Mock;
  const mockNavigateToSocialV1Profile = jest.mocked(navigateToSocialV1Profile);

  beforeEach(async () => {
    jest.clearAllMocks();
    await setupSocialTestSession();
    mockQuery.mockReset().mockResolvedValue(null);
    mockInvalidateQueries.mockResolvedValue(undefined);
    mockBuild.mockReturnValue({ event: 'mocked' });
    mockAddProperties.mockReturnValue({ build: mockBuild });
    jest.mocked(openSocialTraderPreviewIfNotJoined).mockReturnValue(false);
  });

  afterEach(clearSocialTestSession);

  it('opens the trader preview for a shared link when the user has not joined Social', () => {
    jest.mocked(openSocialTraderPreviewIfNotJoined).mockReturnValue(true);

    handleSocialTraderPositionUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });

    expect(openSocialTraderPreviewIfNotJoined).toHaveBeenCalledWith(
      NavigationService.navigation,
      { kind: 'position', traderId: 'trader-1', positionId: 'position-1' },
    );
    expect(mockNavigateToSocialV1Profile).not.toHaveBeenCalled();
  });

  it('opens a notification position directly instead of the trader preview', () => {
    handleSocialTraderPositionUrl({
      actionPath:
        '?positionId=position-1&traderId=trader-1&notification_subtype=follow_newtrade_buy',
    });

    expect(openSocialTraderPreviewIfNotJoined).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.POSITION,
      expect.objectContaining({
        positionId: 'position-1',
        traderId: 'trader-1',
        source: 'notification',
        isSocialV1: true,
      }),
    );
    expect(mockBuild).toHaveBeenCalledTimes(1);
  });

  it('falls back to Social home when the position fails to open', () => {
    mockNavigate.mockImplementationOnce(() => {
      throw new Error('Navigator not ready');
    });

    expect(() =>
      handleSocialTraderPositionUrl({
        actionPath:
          '?positionId=position-1&traderId=trader-1&notification_subtype=follow_newtrade_buy',
      }),
    ).not.toThrow();
    expect(popToSocialTab).toHaveBeenCalledWith(NavigationService.navigation);
  });

  it('navigates to TraderPositionView with positionId and forwards notificationSubtype', () => {
    handleSocialTraderPositionUrl({
      actionPath:
        '?positionId=92d9001b-8b64-4b13-9c1b-ba9292a6099a&traderId=trader-1&deduplication_id=dedup-1&notification_subtype=follow_newtrade_buy',
    });

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(Routes.SOCIAL.POSITION, {
      positionId: '92d9001b-8b64-4b13-9c1b-ba9292a6099a',
      traderId: 'trader-1',
      source: 'notification',
      originalEntryPoint: 'notification',
      notificationSubtype: 'follow_newtrade_buy',
      notificationTemplateVariant: undefined,
      isSocialV1: true,
    });
  });

  it('opens the shared position on the trader profile when no subtype is present', () => {
    handleSocialTraderPositionUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });

    expect(mockNavigateToSocialV1Profile).toHaveBeenCalledWith(
      NavigationService.navigation,
      { traderId: 'trader-1', source: 'deep_link' },
    );
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.SOCIAL.POSITION,
      expect.anything(),
    );
  });

  it('marks a notification position as Social V1', () => {
    handleSocialTraderPositionUrl({
      actionPath:
        '?positionId=position-1&traderId=trader-1&notification_subtype=follow_newtrade_buy',
    });

    expect(mockNavigateToSocialV1Profile).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.POSITION,
      expect.objectContaining({ isSocialV1: true }),
    );
  });

  describe('shared position link on Social V1', () => {
    const position = { positionId: 'position-1', tokenSymbol: 'PEPE' };
    const isPositionRead = (queryKey: unknown[]) =>
      hashKey(queryKey) ===
      hashKey(positionByIdOptions(position.positionId).queryKey);
    const profileResponse = {
      profile: {
        profileId: 'trader-1',
        address: '0xabc',
        name: 'alice',
        imageUrl: 'https://example.com/alice.png',
      },
      stats: { winRate30d: 0.5, pnl30d: 120, tradeCount30d: 4 },
      followerCount: 9,
    };

    const mockQueries = ({
      positionResult = position,
      positionError,
    }: {
      positionResult?: unknown;
      positionError?: Error;
    } = {}) => {
      mockQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) => {
        if (isPositionRead(queryKey)) {
          return positionError
            ? Promise.reject(positionError)
            : Promise.resolve(positionResult);
        }
        return Promise.resolve(profileResponse);
      });
    };

    it('opens the trader profile, then the position sheet with a share button', async () => {
      mockQueries();

      handleSocialTraderPositionUrl({
        actionPath: '?positionId=position-1&traderId=trader-1',
      });

      expect(mockNavigateToSocialV1Profile).toHaveBeenCalledWith(
        NavigationService.navigation,
        { traderId: 'trader-1', source: 'deep_link' },
      );
      await waitFor(() =>
        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.SOCIAL.POSITION_SHEET,
          {
            positionId: 'position-1',
            position,
            author: expect.objectContaining({
              id: 'trader-1',
              username: 'alice',
              address: '0xabc',
            }),
            shareSource: 'deep_link',
          },
        ),
      );
      expect(mockNavigate).not.toHaveBeenCalledWith(
        Routes.SOCIAL.POSITION,
        expect.anything(),
      );
      expect(
        mockNavigateToSocialV1Profile.mock.invocationCallOrder[0],
      ).toBeLessThan(mockNavigate.mock.invocationCallOrder[0]);
    });

    it('stays on the profile when the position cannot be fetched', async () => {
      mockQueries({ positionError: new Error('not found') });

      handleSocialTraderPositionUrl({
        actionPath: '?positionId=position-1&traderId=trader-1',
      });

      await new Promise(process.nextTick);
      expect(mockQuery).toHaveBeenCalledTimes(2);
      expect(mockNavigateToSocialV1Profile).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('opens the sheet with a fallback author when the profile lookup fails', async () => {
      mockQuery.mockImplementation(({ queryKey }: { queryKey: unknown[] }) =>
        isPositionRead(queryKey)
          ? Promise.resolve(position)
          : Promise.reject(new Error('profile failure')),
      );

      handleSocialTraderPositionUrl({
        actionPath: '?positionId=position-1&traderId=trader-1',
      });

      await waitFor(() =>
        expect(mockNavigate).toHaveBeenCalledWith(
          Routes.SOCIAL.POSITION_SHEET,
          expect.objectContaining({
            author: { id: 'trader-1', username: '', winRatePercent: null },
          }),
        ),
      );
    });

    describe('position ownership', () => {
      const ownerProfileResponse = {
        profile: {
          profileId: 'owner-1',
          address: '0xowner',
          name: 'bob',
          imageUrl: 'https://example.com/bob.png',
        },
        stats: { winRate30d: 0.7, pnl30d: 300, tradeCount30d: 8 },
        followerCount: 3,
      };

      const mockOwnedPosition = (ownerProfileId: string) => {
        const ownedPosition = { ...position, profileId: ownerProfileId };
        mockQuery.mockImplementation(
          ({ queryKey }: { queryKey: unknown[] }) => {
            if (isPositionRead(queryKey)) {
              return Promise.resolve(ownedPosition);
            }
            const ownerKey = traderProfileOptions('owner-1').queryKey;
            return Promise.resolve(
              hashKey(queryKey) === hashKey(ownerKey)
                ? ownerProfileResponse
                : profileResponse,
            );
          },
        );
        return ownedPosition;
      };

      it('fetches the trader profile while the position is still pending', async () => {
        mockQuery.mockReturnValue(new Promise(() => undefined));

        handleSocialTraderPositionUrl({
          actionPath: '?positionId=position-1&traderId=trader-1',
        });

        await waitFor(() => expect(mockQuery).toHaveBeenCalledTimes(2));
        expect(mockQuery).toHaveBeenCalledWith(
          expect.objectContaining({
            queryKey: positionByIdOptions('position-1').queryKey,
          }),
        );
        expect(mockQuery).toHaveBeenCalledWith(
          expect.objectContaining({
            queryKey: traderProfileOptions('trader-1').queryKey,
          }),
        );
      });

      it('shows the position under the link trader when its resolved profile owns it', async () => {
        const ownedPosition = mockOwnedPosition('trader-1');

        handleSocialTraderPositionUrl({
          actionPath: '?positionId=position-1&traderId=0xabc',
        });

        await waitFor(() =>
          expect(mockNavigate).toHaveBeenCalledWith(
            Routes.SOCIAL.POSITION_SHEET,
            expect.objectContaining({
              position: ownedPosition,
              author: expect.objectContaining({ id: 'trader-1' }),
            }),
          ),
        );
        expect(mockNavigateToSocialV1Profile).toHaveBeenCalledTimes(1);
      });

      it('opens the real owner profile and attributes the position to them on a mismatch', async () => {
        const ownedPosition = mockOwnedPosition('owner-1');

        handleSocialTraderPositionUrl({
          actionPath: '?positionId=position-1&traderId=trader-1',
        });

        await waitFor(() =>
          expect(mockNavigate).toHaveBeenCalledWith(
            Routes.SOCIAL.POSITION_SHEET,
            {
              positionId: 'position-1',
              position: ownedPosition,
              author: expect.objectContaining({
                id: 'owner-1',
                username: 'bob',
                address: '0xowner',
              }),
              shareSource: 'deep_link',
            },
          ),
        );
        expect(mockNavigateToSocialV1Profile).toHaveBeenLastCalledWith(
          NavigationService.navigation,
          {
            traderId: 'owner-1',
            traderName: 'bob',
            traderAddress: '0xowner',
            traderAvatarUri: 'https://example.com/bob.png',
            source: 'deep_link',
          },
        );
        expect(mockNavigate).not.toHaveBeenCalledWith(
          Routes.SOCIAL.POSITION_SHEET,
          expect.objectContaining({
            author: expect.objectContaining({ id: 'trader-1' }),
          }),
        );
      });
    });
  });

  it('decodes encoded positionId, traderId, and subtype values', () => {
    handleSocialTraderPositionUrl({
      actionPath:
        '?positionId=position%20id%2Fwith%20reserved%3Fchars&traderId=trader%20id%2Fwith%20reserved%3Fchars&deduplication_id=dedup%20id%2Fwith%20reserved%3Fchars&notification_subtype=follow%20newtrade%2Fbuy',
    });

    expect(mockNavigate).toHaveBeenCalledWith(Routes.SOCIAL.POSITION, {
      positionId: 'position id/with reserved?chars',
      traderId: 'trader id/with reserved?chars',
      source: 'notification',
      originalEntryPoint: 'notification',
      notificationSubtype: 'follow newtrade/buy',
      notificationTemplateVariant: undefined,
      isSocialV1: true,
    });
    expect(DevLogger.log).not.toHaveBeenCalled();
  });

  it.each([
    'follow_newtrade_buy',
    'follow_newtrade_sell',
    'follow_newtrade_perp_long',
    'follow_newtrade_perp_short',
  ])('forwards subtype %s through to the destination screen', (subtype) => {
    handleSocialTraderPositionUrl({
      actionPath: `?positionId=position-1&traderId=trader-1&notification_subtype=${subtype}`,
    });

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.POSITION,
      expect.objectContaining({ notificationSubtype: subtype }),
    );
  });

  it('falls back to social leaderboard when traderId is missing', () => {
    handleSocialTraderPositionUrl({
      actionPath: '?positionId=92d9001b-8b64-4b13-9c1b-ba9292a6099a',
    });

    expect(popToSocialTab).toHaveBeenCalledWith(NavigationService.navigation);
  });

  it('falls back to social leaderboard when positionId is missing', () => {
    handleSocialTraderPositionUrl({ actionPath: '' });

    expect(popToSocialTab).toHaveBeenCalledWith(NavigationService.navigation);
    expect(DevLogger.log).toHaveBeenCalledWith(
      '[handleSocialTraderPositionUrl] Missing positionId or traderId, falling back to social leaderboard',
    );
  });

  it('falls back to social leaderboard when positionId is blank', () => {
    handleSocialTraderPositionUrl({
      actionPath: '?positionId=%20%20&traderId=trader-1',
    });

    expect(popToSocialTab).toHaveBeenCalledWith(NavigationService.navigation);
  });

  it('invalidates open and closed position queries before navigating', () => {
    handleSocialTraderPositionUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });

    for (const status of ['open', 'closed'] as const) {
      for (const { queryKey } of [
        traderPositionsOptions(status, 'trader-1'),
        paginatedTraderPositionsOptions(status, 'trader-1'),
      ]) {
        expect(
          mockInvalidateQueries.mock.calls.some(
            ([filters]) =>
              filters.refetchType === 'none' &&
              partialMatchKey(queryKey, filters.queryKey),
          ),
        ).toBe(true);
      }
    }

    const firstInvalidationOrder =
      mockInvalidateQueries.mock.invocationCallOrder[0];
    const navigationOrder =
      mockNavigateToSocialV1Profile.mock.invocationCallOrder[0];
    expect(firstInvalidationOrder).toBeLessThan(navigationOrder);
  });

  it('does not invalidate queries when traderId is missing', () => {
    handleSocialTraderPositionUrl({
      actionPath: '?positionId=position-1',
    });

    expect(mockInvalidateQueries).not.toHaveBeenCalled();
    expect(popToSocialTab).toHaveBeenCalledWith(NavigationService.navigation);
  });

  it('does not invalidate queries when positionId is missing', () => {
    handleSocialTraderPositionUrl({
      actionPath: '?traderId=trader-1',
    });

    expect(mockInvalidateQueries).not.toHaveBeenCalled();
    expect(popToSocialTab).toHaveBeenCalledWith(NavigationService.navigation);
  });

  it('still navigates when invalidation rejects', async () => {
    mockInvalidateQueries.mockRejectedValueOnce(new Error('cache failure'));

    handleSocialTraderPositionUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });

    expect(mockNavigateToSocialV1Profile).toHaveBeenCalledWith(
      NavigationService.navigation,
      { traderId: 'trader-1', source: 'deep_link' },
    );

    await waitFor(() =>
      expect(DevLogger.log).toHaveBeenCalledWith(
        '[handleSocialTraderPositionUrl] Failed to invalidate position queries',
      ),
    );
  });

  it('extracts notification_template_variant from the URL and forwards it through navigation', () => {
    handleSocialTraderPositionUrl({
      actionPath:
        '?positionId=position-1&traderId=trader-1&notification_subtype=follow_newtrade_perp_long&notification_template_variant=urgency',
    });

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.POSITION,
      expect.objectContaining({ notificationTemplateVariant: 'urgency' }),
    );
  });

  it('includes notification_template_variant on the analytics event when present', () => {
    handleSocialTraderPositionUrl({
      actionPath:
        '?positionId=position-1&traderId=trader-1&notification_subtype=follow_newtrade_perp_long&notification_template_variant=question',
    });

    expect(mockAddProperties).toHaveBeenCalledWith({
      notification_subtype: 'follow_newtrade_perp_long',
      notification_template_variant: 'question',
    });
  });

  it('includes deduplication_id on the notification click when the push URL has one', () => {
    handleSocialTraderPositionUrl({
      actionPath:
        '?positionId=position-1&traderId=trader-1&deduplication_id=dedup-1&notification_subtype=follow_newtrade_buy',
    });

    expect(mockAddProperties).toHaveBeenCalledWith({
      notification_subtype: 'follow_newtrade_buy',
      deduplication_id: 'dedup-1',
    });
  });

  it('omits notification_template_variant from the analytics event when the param is absent', () => {
    handleSocialTraderPositionUrl({
      actionPath:
        '?positionId=position-1&traderId=trader-1&notification_subtype=follow_newtrade_buy',
    });

    expect(mockAddProperties).toHaveBeenCalledWith({
      notification_subtype: 'follow_newtrade_buy',
    });
    expect(mockAddProperties.mock.calls[0]?.[0]).not.toHaveProperty(
      'deduplication_id',
    );
  });

  it('falls back to social leaderboard on navigation errors', () => {
    mockNavigate.mockImplementationOnce(() => {
      throw new Error('Navigation error');
    });

    handleSocialTraderPositionUrl({
      actionPath:
        '?positionId=92d9001b-8b64-4b13-9c1b-ba9292a6099a&traderId=trader-1&notification_subtype=follow_newtrade_buy',
    });

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(popToSocialTab).toHaveBeenCalledWith(NavigationService.navigation);
  });

  it('falls back to the Social tab when the link has no params', () => {
    handleSocialTraderPositionUrl({ actionPath: '' });

    expect(popToSocialTab).toHaveBeenCalledWith(NavigationService.navigation);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
