/* eslint-disable @typescript-eslint/no-deprecated */
import { createDeferredPromise } from '@metamask/utils';
import Engine from '#app/core/Engine';
import { resetSocialSession } from '#app/core/Social';
import {
  clearSocialTestSession,
  createPosition,
  createTraderProfileResponse,
  jsonResponse,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import Routes from '../../../../../constants/navigation/Routes';
import NavigationService from '../../../../NavigationService';
import ReactQueryService from '../../../../ReactQueryService';
import { handleSocialPostUrl } from '../handleSocialPostUrl';
import { navigateToSocialV1Profile } from '../../../../../components/Views/SocialLeaderboard/navigation/navigateToSocialV1Profile';

jest.mock(
  '../../../../../components/Views/SocialLeaderboard/navigation/navigateToSocialV1Profile',
  () => ({ navigateToSocialV1Profile: jest.fn() }),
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

jest.mock('#app/core/ReactQueryService', () => {
  const { QueryClient } = jest.requireActual<
    typeof import('@tanstack/react-query')
  >('@tanstack/react-query');
  return {
    __esModule: true,
    default: { queryClient: new QueryClient() },
  };
});

jest.mock('../../../../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: jest.fn(),
  },
}));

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

const POSITION = createPosition({
  positionId: 'position-1',
  profileId: 'trader-1',
});

const PROFILE_RESPONSE = createTraderProfileResponse({
  profile: {
    profileId: 'trader-1',
    address: '0xabc',
    name: 'satoshi',
    imageUrl: 'https://example.com/a.png',
    allAddresses: [],
  },
  stats: { winRate30d: 0.92, pnl30d: 1200, tradeCount30d: 30 },
  followerCount: 7,
});

// The handler fires its navigation from a floating promise.
const flushAsync = (): Promise<void> =>
  new Promise((resolve) => process.nextTick(resolve));

describe('handleSocialPostUrl', () => {
  const mockNavigate = NavigationService.navigation.navigate as jest.Mock;
  const originalFetch = globalThis.fetch;
  const request = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
  const mockNavigateToProfile = jest.mocked(navigateToSocialV1Profile);

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.useFakeTimers({ doNotFake: ['nextTick'] });
    await setupSocialTestSession();
    mockBuild.mockReturnValue({ event: 'mocked' });
    mockAddProperties.mockReturnValue({ build: mockBuild });
    globalThis.fetch = request
      .mockReset()
      .mockImplementation(async (url) =>
        jsonResponse(
          typeof url === 'string' && url.endsWith('/profile')
            ? PROFILE_RESPONSE
            : POSITION,
        ),
      );
  });

  afterEach(() => {
    clearSocialTestSession();
    ReactQueryService.queryClient.clear();
    globalThis.fetch = originalFetch;
    jest.useRealTimers();
  });

  it('opens the post detail sheet with the fetched position and author', async () => {
    handleSocialPostUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });
    await flushAsync();

    expect(mockNavigate).toHaveBeenCalledWith(Routes.SOCIAL.POSITION_SHEET, {
      positionId: 'position-1',
      position: POSITION,
      author: {
        id: 'trader-1',
        username: 'satoshi',
        address: '0xabc',
        avatarUri: 'https://example.com/a.png',
        winRatePercent: 92,
        pnl30d: 1200,
        tradeCount30d: 30,
        followerCount: 7,
        verified: false,
      },
    });
    expect(mockNavigateToProfile).not.toHaveBeenCalled();
  });

  it('starts the position and author requests before either resolves', async () => {
    const pending = createDeferredPromise<Response>();
    const author = createDeferredPromise<Response>();
    request.mockImplementation(async (url) =>
      typeof url === 'string' && url.endsWith('/traders/position/position-1')
        ? pending.promise
        : author.promise,
    );

    handleSocialPostUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });
    await flushAsync();

    try {
      expect(request).toHaveBeenCalledWith(
        expect.stringContaining('/traders/position/position-1'),
        expect.anything(),
      );
      expect(request).toHaveBeenCalledWith(
        expect.stringContaining('/traders/trader-1/profile'),
        expect.anything(),
      );
    } finally {
      pending.resolve(jsonResponse(POSITION));
      author.resolve(jsonResponse(PROFILE_RESPONSE));
      await flushAsync();
    }
  });

  it('discards a pending position when the session retires', async () => {
    const pending = createDeferredPromise<Response>();
    request.mockImplementation(async (url) =>
      typeof url === 'string' && url.endsWith('/traders/position/position-1')
        ? pending.promise
        : jsonResponse(PROFILE_RESPONSE),
    );
    handleSocialPostUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });
    await flushAsync();
    expect(request).toHaveBeenCalledWith(
      expect.stringContaining('/traders/position/position-1'),
      expect.anything(),
    );

    resetSocialSession();
    pending.resolve(jsonResponse(POSITION));
    await flushAsync();

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('attributes the post to its real owner when the link trader does not own it', async () => {
    const ownedPosition = {
      ...POSITION,
      profileId: 'owner-1',
    };
    request.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : '';
      if (url.endsWith('/traders/position/position-1')) {
        return jsonResponse(ownedPosition);
      }
      return jsonResponse(
        url.endsWith('/traders/owner-1/profile')
          ? {
              ...PROFILE_RESPONSE,
              profile: {
                ...PROFILE_RESPONSE.profile,
                profileId: 'owner-1',
                address: '0xowner',
                name: 'bob',
                imageUrl: null,
              },
            }
          : PROFILE_RESPONSE,
      );
    });

    handleSocialPostUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });
    await flushAsync();
    await flushAsync();

    expect(mockNavigate).toHaveBeenCalledWith(Routes.SOCIAL.POSITION_SHEET, {
      positionId: 'position-1',
      position: ownedPosition,
      author: expect.objectContaining({ id: 'owner-1', username: 'bob' }),
    });
  });

  it('falls back to the profile when the post is hidden or removed', async () => {
    request.mockImplementation(async () => jsonResponse(null, 404));

    handleSocialPostUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });
    await flushAsync();

    expect(mockNavigateToProfile).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalledWith(
      Routes.SOCIAL.POSITION_SHEET,
      expect.anything(),
    );
  });

  it('does not send either request when the wallet locks before link resolution', async () => {
    Object.assign(Engine.context.KeyringController.state, {
      isUnlocked: false,
    });

    handleSocialPostUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });
    await flushAsync();

    expect(request).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockNavigateToProfile).toHaveBeenCalledTimes(1);
  });

  it('falls back to the profile when the position resolves to nothing', async () => {
    request.mockImplementation(async () => jsonResponse(null));

    handleSocialPostUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });
    await flushAsync();

    expect(mockNavigateToProfile).toHaveBeenCalledTimes(1);
  });

  it('falls back to the profile when the link carries no ids', async () => {
    handleSocialPostUrl({ actionPath: '' });
    await flushAsync();

    expect(mockNavigateToProfile).toHaveBeenCalledTimes(1);
    expect(request).not.toHaveBeenCalled();
  });

  it('still opens the sheet with a degraded author when the profile fetch fails', async () => {
    request.mockImplementation(async (url) =>
      typeof url === 'string' && url.endsWith('/profile')
        ? jsonResponse(null, 404)
        : jsonResponse(POSITION),
    );

    handleSocialPostUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });
    await flushAsync();

    expect(mockNavigate).toHaveBeenCalledWith(Routes.SOCIAL.POSITION_SHEET, {
      positionId: 'position-1',
      position: POSITION,
      author: { id: 'trader-1', username: '', winRatePercent: null },
    });
  });

  it('forwards deduplication_id onto the notification click', async () => {
    handleSocialPostUrl({
      actionPath:
        '?positionId=position-1&traderId=trader-1&deduplication_id=dedup-1&notification_subtype=your_trader_was_copied',
    });
    await flushAsync();

    expect(mockAddProperties).toHaveBeenCalledWith({
      notification_subtype: 'your_trader_was_copied',
      deduplication_id: 'dedup-1',
    });
  });

  it('tracks the notification click with its subtype', async () => {
    handleSocialPostUrl({
      actionPath:
        '?positionId=position-1&traderId=trader-1&notification_subtype=your_trader_was_copied&notification_template_variant=v1',
    });
    await flushAsync();

    expect(mockAddProperties).toHaveBeenCalledWith(
      expect.objectContaining({
        notification_subtype: 'your_trader_was_copied',
        notification_template_variant: 'v1',
      }),
    );
  });

  it('does not track a click for a link that did not come from a notification', async () => {
    handleSocialPostUrl({
      actionPath: '?positionId=position-1&traderId=trader-1',
    });
    await flushAsync();

    expect(mockAddProperties).not.toHaveBeenCalled();
  });
});
