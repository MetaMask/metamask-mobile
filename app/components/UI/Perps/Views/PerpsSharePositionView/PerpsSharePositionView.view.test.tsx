import '../../../../../../tests/component-view/mocks';
import '../../../../../../tests/component-view/api-mocking/socialSession';

import React, { useEffect, type ComponentType } from 'react';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '#app/__mocks__/@react-native-community/netinfo';
import { Text } from 'react-native';
import {
  useNavigation,
  useRoute,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { Position } from '@metamask/perps-controller';
import type { Position as SocialPosition } from '#app/core/Social';
import {
  createSwapCommentResponse,
  jsonResponse,
  mockSocialOpenPosition,
} from '#app/core/Social/testUtils';
import {
  defaultPositionForViews,
  renderPerpsView,
} from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import { getRouteProbeTestId } from '../../../../../../tests/component-view/render';
import {
  clearLeaderboardApiMock,
  setupLeaderboardApiMock,
} from '../../../../../../tests/component-view/api-mocking/socialLeaderboard';
import { PerpsSharePositionSheetSelectorsIDs } from '../../Perps.testIds';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import Routes from '../../../../../constants/navigation/Routes';
import type { RootState } from '../../../../../reducers';
import type { DeepPartial } from '../../../../../util/test/renderWithProvider';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { strings } from '../../../../../../locales/i18n';
import {
  SocialPostComposerView,
  SocialPostComposerViewSelectorsIDs,
} from '../../../../Views/SocialLeaderboard/SocialPostComposerView';
import PerpsSharePositionView from './PerpsSharePositionView';
import { PERPS_SHARE_POSITION_INTERACTION_TYPE } from './PerpsSharePositionView.constants';
import { CV_SOCIAL_PROFILE } from '../../../../../../tests/component-view/presets/socialLeaderboard';

const LINKED_ADDRESS = '0x0000000000000000000000000000000000000001';
const MARKET_PRICE = '2900';

const socialEthLong: SocialPosition = mockSocialOpenPosition({
  positionAmount: 2.5,
  boughtUsd: 5000,
  costBasis: 500,
  currentValueUSD: 5100,
  pnlValueUsd: 100,
  pnlPercent: 20,
  perpLeverage: 10,
  positionAmountWithLeverage: 2.5,
});

const profileOverrides: DeepPartial<RootState> = {
  engine: {
    backgroundState: {
      KeyringController: { isUnlocked: true },
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          perpsSocialEnabled: {
            enabled: true,
            minimumVersion: '0.0.0',
          },
          aiSocialLeaderboardEnabled: {
            enabled: true,
            minimumVersion: '0.0.0',
          },
        },
      },
      ProfileController: {
        profile: {
          profileId: CV_SOCIAL_PROFILE.profileId,
          username: 'trader',
          displayName: 'trader',
          bio: '',
          linkedAddresses: [`eip155:1:${LINKED_ADDRESS}`],
          avatarUrl: '',
          tradingPrivacy: 'public',
          connectedToX: false,
          createdAt: '',
          updatedAt: '',
        },
      },
    },
  },
};

const routeParamsByName: Record<string, unknown> = {};

const createParamsProbe = (routeName: string): ComponentType<unknown> => {
  const ParamsProbe = () => {
    const { params } = useRoute();
    useEffect(() => {
      routeParamsByName[routeName] = params;
    }, [params]);
    return <Text testID={getRouteProbeTestId(routeName)}>{routeName}</Text>;
  };
  return ParamsProbe as ComponentType<unknown>;
};

const PERPS_POSITION_HOST = 'PerpsPositionHost';

const ModalStack = createNativeStackNavigator();

const ShareModalStack = () => (
  <ModalStack.Navigator>
    <ModalStack.Screen
      name={Routes.PERPS.MODALS.SHARE_POSITION}
      component={PerpsSharePositionView as unknown as ComponentType<unknown>}
    />
  </ModalStack.Navigator>
);

const RootLauncher = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  useEffect(() => {
    navigation.navigate(Routes.PERPS.ROOT, { screen: PERPS_POSITION_HOST });
  }, [navigation]);
  return null;
};

const createPositionHost = (
  position: Position,
  accountAddress: string,
): ComponentType<unknown> => {
  const PositionHost = () => {
    const navigation = useNavigation<NavigationProp<ParamListBase>>();
    useEffect(() => {
      navigation.navigate(Routes.PERPS.MODALS.ROOT, {
        screen: Routes.PERPS.MODALS.SHARE_POSITION,
        params: {
          position,
          marketPrice: MARKET_PRICE,
          accountAddress,
          socialPosition: socialEthLong,
        },
      });
    }, [navigation]);
    return (
      <Text testID={getRouteProbeTestId(PERPS_POSITION_HOST)}>
        {PERPS_POSITION_HOST}
      </Text>
    );
  };
  return PositionHost as ComponentType<unknown>;
};

const renderSharePositionSheet = ({
  position = defaultPositionForViews,
  accountAddress = LINKED_ADDRESS,
  withRealComposer = false,
}: {
  position?: Position;
  accountAddress?: string;
  withRealComposer?: boolean;
} = {}) =>
  renderPerpsView(RootLauncher, 'ShareLauncher', {
    overrides: profileOverrides,
    extraRoutes: [
      {
        name: PERPS_POSITION_HOST,
        Component: createPositionHost(position, accountAddress),
        mount: 'perps-root',
      },
      {
        name: Routes.PERPS.MODALS.ROOT,
        Component: ShareModalStack as ComponentType<unknown>,
        mount: 'perps-root',
      },
      {
        name: Routes.PERPS.PNL_HERO_CARD,
        Component: createParamsProbe(Routes.PERPS.PNL_HERO_CARD),
        mount: 'perps-root',
      },
      {
        name: Routes.SOCIAL.POST_COMPOSER,
        Component: withRealComposer
          ? (SocialPostComposerView as unknown as ComponentType<unknown>)
          : createParamsProbe(Routes.SOCIAL.POST_COMPOSER),
      },
      {
        name: Routes.HOME_TABS,
        Component: createParamsProbe(Routes.HOME_TABS),
      },
    ],
  });

describe('PerpsSharePositionView', () => {
  const network = NetInfo as unknown as typeof NetInfoMock;
  afterEach(() => {
    network.__resetMockNetInfo();
    clearLeaderboardApiMock();
    Object.keys(routeParamsByName).forEach(
      (routeName) => delete routeParamsByName[routeName],
    );
  });

  it('renders both share options and enables Post to MetaMask once the position is indexed', async () => {
    setupLeaderboardApiMock({ openPositions: [socialEthLong] });

    renderSharePositionSheet();

    await waitFor(() =>
      expect(
        screen.getByText(strings('perps.share_position.title')),
      ).toBeOnTheScreen(),
    );
    expect(
      screen.getByText(strings('perps.share_position.post_to_metamask')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('perps.share_position.new_badge')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('perps.share_position.post_to_metamask_description'),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('perps.share_position.share_externally')),
    ).toBeOnTheScreen();
    await waitFor(() =>
      expect(
        screen.getByTestId(
          PerpsSharePositionSheetSelectorsIDs.POST_TO_METAMASK,
        ),
      ).toBeEnabled(),
    );
  });

  it('opens the composer with the matching Social position and the Trending redirect', async () => {
    setupLeaderboardApiMock({ openPositions: [socialEthLong] });
    renderSharePositionSheet();
    fireEvent.press(
      await screen.findByTestId(
        PerpsSharePositionSheetSelectorsIDs.POST_TO_METAMASK,
      ),
    );

    await waitFor(() =>
      expect(
        screen.getByTestId(getRouteProbeTestId(Routes.SOCIAL.POST_COMPOSER)),
      ).toBeOnTheScreen(),
    );
    expect(routeParamsByName[Routes.SOCIAL.POST_COMPOSER]).toEqual({
      position: socialEthLong,
      entryPoint: 'perps',
    });
    await waitFor(() =>
      expect(
        screen.queryByTestId(PerpsSharePositionSheetSelectorsIDs.SHEET),
      ).not.toBeOnTheScreen(),
    );
  });

  it('does not render a disabled Post to MetaMask state', async () => {
    setupLeaderboardApiMock({ openPositions: [socialEthLong] });
    renderSharePositionSheet();

    await waitFor(() =>
      expect(
        screen.getByText(strings('perps.share_position.post_to_metamask')),
      ).toBeOnTheScreen(),
    );
    expect(
      screen.getByText(
        strings('perps.share_position.post_to_metamask_description'),
      ),
    ).toBeOnTheScreen();
    expect(
      screen.queryByText("This position isn't ready to post yet"),
    ).toBeNull();
    expect(
      screen.queryByText(
        "Only positions from your profile's wallet can be posted",
      ),
    ).toBeNull();
    expect(
      screen.getByTestId(PerpsSharePositionSheetSelectorsIDs.POST_TO_METAMASK),
    ).toBeEnabled();
    expect(
      screen.getByTestId(PerpsSharePositionSheetSelectorsIDs.SHARE_EXTERNALLY),
    ).toBeEnabled();
  });

  it('posts through the composer and lands on the Trending feed', async () => {
    network.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    const swapComment = createSwapCommentResponse({
      chain: 'hyperliquid',
      tokenAddress: 'ETH',
      positionUid: socialEthLong.positionId,
      feedItem: null,
      author: { id: CV_SOCIAL_PROFILE.profileId, name: 'trader' },
    });
    const requests = setupLeaderboardApiMock({
      openPositions: [socialEthLong],
      swapComment,
    });
    renderSharePositionSheet({ withRealComposer: true });
    fireEvent.press(
      await screen.findByTestId(
        PerpsSharePositionSheetSelectorsIDs.POST_TO_METAMASK,
      ),
    );
    fireEvent.changeText(
      await screen.findByTestId(SocialPostComposerViewSelectorsIDs.INPUT),
      'Long ETH into the weekend',
    );
    fireEvent.press(
      await screen.findByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    );

    await waitFor(() =>
      expect(
        screen.getByTestId(getRouteProbeTestId(Routes.HOME_TABS)),
      ).toBeOnTheScreen(),
    );
    expect(routeParamsByName[Routes.HOME_TABS]).toEqual({
      screen: Routes.SOCIAL.TAB,
      params: { initialTab: 'trending' },
    });
    expect(requests).toHaveBeenCalledWith({
      method: 'POST',
      url: expect.stringMatching(/\/api\/v1\/swap-comments$/u),
      body: {
        positionUid: socialEthLong.positionId,
        commentText: 'Long ETH into the weekend',
        source: 'metamask-mobile',
      },
    });
    expect(
      screen.queryByTestId(SocialPostComposerViewSelectorsIDs.POST_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('keeps an unconfirmed draft through a conflict until the user posts again', async () => {
    const draft = 'Long ETH into the weekend';
    let attempts = 0;
    setupLeaderboardApiMock({
      openPositions: [socialEthLong],
      reply: ({ method, url }): Promise<Response> | undefined => {
        if (method !== 'POST' || !url.endsWith('/swap-comments'))
          return undefined;
        attempts++;
        return Promise.resolve(
          attempts === 1
            ? jsonResponse({}, 409)
            : jsonResponse(
                createSwapCommentResponse({ commentText: draft }),
                201,
              ),
        );
      },
    });
    renderSharePositionSheet({ withRealComposer: true });
    fireEvent.press(
      await screen.findByTestId(
        PerpsSharePositionSheetSelectorsIDs.POST_TO_METAMASK,
      ),
    );
    const { INPUT, POST_BUTTON } = SocialPostComposerViewSelectorsIDs;
    fireEvent.changeText(await screen.findByTestId(INPUT), draft);

    // The NetInfo fixture starts offline. Reconnection never resends a tap.
    fireEvent.press(screen.getByTestId(POST_BUTTON));
    act(() =>
      network.__setMockNetInfo({ type: 'unknown', isInternetReachable: null }),
    );
    expect(attempts).toBe(0);
    act(() => {
      fireEvent.press(screen.getByTestId(POST_BUTTON));
      fireEvent.press(screen.getByTestId(POST_BUTTON));
    });

    await waitFor(() =>
      expect(
        screen.getByText(strings('social_leaderboard.composer.unconfirmed')),
      ).toBeOnTheScreen(),
    );
    expect(screen.getByTestId(INPUT)).toHaveDisplayValue(draft);
    expect(attempts).toBe(1);
    expect(
      screen.queryByTestId(getRouteProbeTestId(Routes.HOME_TABS)),
    ).not.toBeOnTheScreen();
    fireEvent.press(screen.getByTestId(POST_BUTTON));
    await waitFor(() =>
      expect(
        screen.getByTestId(getRouteProbeTestId(Routes.HOME_TABS)),
      ).toBeOnTheScreen(),
    );
    expect(attempts).toBe(2);
  });

  it('opens the PnL hero card from Share externally', async () => {
    setupLeaderboardApiMock({ openPositions: [socialEthLong] });
    renderSharePositionSheet();

    fireEvent.press(
      await screen.findByTestId(
        PerpsSharePositionSheetSelectorsIDs.SHARE_EXTERNALLY,
      ),
    );

    await waitFor(() =>
      expect(
        screen.getByTestId(getRouteProbeTestId(Routes.PERPS.PNL_HERO_CARD)),
      ).toBeOnTheScreen(),
    );
    expect(routeParamsByName[Routes.PERPS.PNL_HERO_CARD]).toEqual({
      position: defaultPositionForViews,
      marketPrice: MARKET_PRICE,
    });
    expect(
      screen.queryByTestId(PerpsSharePositionSheetSelectorsIDs.SHEET),
    ).not.toBeOnTheScreen();
  });

  it.each([
    [
      'Post to MetaMask',
      PerpsSharePositionSheetSelectorsIDs.POST_TO_METAMASK,
      Routes.SOCIAL.POST_COMPOSER,
      PERPS_SHARE_POSITION_INTERACTION_TYPE.POST_TO_METAMASK,
    ],
    [
      'Share externally',
      PerpsSharePositionSheetSelectorsIDs.SHARE_EXTERNALLY,
      Routes.PERPS.PNL_HERO_CARD,
      PERPS_SHARE_POSITION_INTERACTION_TYPE.SHARE_EXTERNALLY,
    ],
  ])(
    'acts on only the first tap when %s is tapped twice',
    async (_, rowTestId, destinationRoute, interactionType) => {
      const trackEvent = jest.spyOn(analytics, 'trackEvent');
      try {
        setupLeaderboardApiMock({ openPositions: [socialEthLong] });
        renderSharePositionSheet();
        const row = await screen.findByTestId(rowTestId);

        act(() => {
          fireEvent.press(row);
          fireEvent.press(row);
        });

        await waitFor(() =>
          expect(
            screen.getAllByTestId(getRouteProbeTestId(destinationRoute)),
          ).toHaveLength(1),
        );
        expect(
          trackEvent.mock.calls.filter(
            ([event]) => event.properties?.interaction_type === interactionType,
          ),
        ).toHaveLength(1);
      } finally {
        trackEvent.mockRestore();
      }
    },
  );

  it('tracks the sheet display and the selected option', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    try {
      setupLeaderboardApiMock({ openPositions: [socialEthLong] });
      renderSharePositionSheet();
      const expectInteraction = (interactionType: string) =>
        expect(trackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEvents.PERPS_UI_INTERACTION.category,
            properties: expect.objectContaining({
              interaction_type: interactionType,
              asset: 'ETH',
              direction: 'long',
            }),
          }),
        );

      await waitFor(() =>
        expectInteraction(
          PERPS_SHARE_POSITION_INTERACTION_TYPE.SHEET_DISPLAYED,
        ),
      );

      fireEvent.press(
        screen.getByTestId(
          PerpsSharePositionSheetSelectorsIDs.SHARE_EXTERNALLY,
        ),
      );

      await waitFor(() =>
        expectInteraction(
          PERPS_SHARE_POSITION_INTERACTION_TYPE.SHARE_EXTERNALLY,
        ),
      );
    } finally {
      trackEvent.mockRestore();
    }
  });
});
