/**
 * Component-view renderers for Top Traders / Social Leaderboard screens.
 *
 * Provides:
 * - renderTopTradersView – standalone leaderboard page
 * - renderTopTradersViewWithRoutes – leaderboard + extra registered routes (use for navigation assertions)
 * - renderTopTradersViewWithProps – leaderboard with host-owned props (pinned type, V1 chrome)
 * - renderHomeTopTradersSection – homepage "Top traders" carousel inside a measurable homepage viewport
 * - renderSocialMarkersBottomSheet – trades behind a tapped chart avatar marker
 */

import '../mocks';
import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import { CommonActions, useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../app/core/NavigationService/types';
import { AccountGroupType, AccountWalletType } from '@metamask/account-api';
import type { AccountTreeControllerState } from '@metamask/account-tree-controller';
import { SolAccountType, SolScope } from '@metamask/keyring-api';
import type { DeepPartial } from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';
import {
  getRouteProbeTestId,
  renderComponentViewScreen,
  renderScreenWithRoutes,
} from '../render';
import Routes from '../../../app/constants/navigation/Routes';
import ReduxService from '../../../app/core/redux/ReduxService';
import type { ReduxStore } from '../../../app/core/redux/types';
import TopTradersView from '../../../app/components/Views/SocialLeaderboard/TopTradersView/TopTradersView';
import {
  SOCIAL_ONBOARDING_AB_KEY,
  SocialOnboardingVariant,
} from '../../../app/components/Views/SocialLeaderboard/ProfileOnboarding/abTestConfig';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import TopTradersSection from '../../../app/components/Views/Homepage/Sections/TopTraders/TopTradersSection';
import {
  HomepageEntryPoints,
  HomepageScrollContext,
  // eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
} from '../../../app/components/Views/Homepage/context/HomepageScrollContext';
import {
  initialStateSocialLeaderboard,
  makeVersionFlag,
  type SocialLeaderboardPresetOptions,
} from '../presets/socialLeaderboard';
import SocialProfileOnboardingView from '../../../app/components/Views/SocialLeaderboard/ProfileOnboarding';
import ProfileGateSheet from '../../../app/components/Views/SocialLeaderboard/ProfileGateSheet';
import MyProfileView from '../../../app/components/Views/SocialLeaderboard/MyProfileView/MyProfileView';
import SocialV1View from '../../../app/components/Views/SocialLeaderboard/SocialV1View';
import TraderProfileView from '../../../app/components/Views/SocialLeaderboard/TraderProfileView';
import GifPickerSheet from '../../../app/components/Views/SocialLeaderboard/SocialPostComposerView/GifPickerSheet';
import SocialPostDecisionView from '../../../app/components/Views/SocialLeaderboard/SocialPostDecisionView';
import type { SocialPostDecisionViewParams } from '../../../app/components/Views/SocialLeaderboard/SocialPostDecisionView/SocialPostDecisionView.types';
import SocialPostAppealView from '../../../app/components/Views/SocialLeaderboard/SocialPostAppealView';
import SocialPostPage from '../../../app/components/Views/SocialLeaderboard/SocialPostPage';
import type { SocialPostAppealViewParams } from '../../../app/components/Views/SocialLeaderboard/SocialPostAppealView/SocialPostAppealView.types';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import NotificationSettingsSection from '../../../app/components/Views/Settings/NotificationsSettings/NotificationSettingsSection';
import { AccessRestrictedProvider } from '../../../app/components/UI/Compliance';
import SocialMarkersBottomSheet, {
  type SocialMarkersBottomSheetParams,
} from '../../../app/components/UI/Charts/socialMarkers/SocialMarkersBottomSheet';
import {
  SOCIAL_V1_AB_KEY,
  SocialV1Variant,
} from '../../../app/constants/socialV1';
import { createStateFixture } from '../stateFixture';

type TopTradersViewProps = React.ComponentProps<typeof TopTradersView>;

interface ExtraRoute {
  name: string;
  Component?: React.ComponentType<object>;
}

function SocialV1ViewWithCompliance() {
  return (
    <AccessRestrictedProvider>
      <SocialV1View />
    </AccessRestrictedProvider>
  );
}

function SocialPostPageWithCompliance() {
  return (
    <AccessRestrictedProvider>
      <SocialPostPage />
    </AccessRestrictedProvider>
  );
}

// ---------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------

export interface RenderSocialLeaderboardOptions {
  presetOptions?: SocialLeaderboardPresetOptions;
  overrides?: DeepPartial<RootState>;
}

export const CV_TRADER_PROFILE_PARAMS = {
  traderId: 'trader-1',
  traderName: 'alpha.eth',
  traderAddress: '0x0000000000000000000000000000000000000001',
  source: 'leaderboard',
  traderRank: 1,
} as const;

/**
 * Renders `TraderProfileView` with the leaderboard preset and optional extra
 * routes. Route params default to the shared fixture trader.
 */
export function renderTraderProfileView(
  extraRoutes: ExtraRoute[] = [],
  options: RenderSocialLeaderboardOptions & {
    initialParams?: Record<string, unknown>;
  } = {},
) {
  const { presetOptions, overrides, initialParams } = options;
  const builder = initialStateSocialLeaderboard(presetOptions);
  if (overrides) builder.withOverrides(overrides);

  return renderScreenWithRoutes(
    TraderProfileView,
    { name: Routes.SOCIAL.PROFILE },
    extraRoutes,
    { state: builder.build() },
    initialParams ?? CV_TRADER_PROFILE_PARAMS,
  );
}

/**
 * Renders the Settings trading-signals section (thresholds and per-trader
 * notification switches) through the social leaderboard preset.
 */
export function renderSocialAINotificationSettingsSection(
  options: RenderSocialLeaderboardOptions = {},
) {
  const { presetOptions, overrides } = options;
  const builder = initialStateSocialLeaderboard(presetOptions);
  if (overrides) builder.withOverrides(overrides);

  return renderComponentViewScreen(
    NotificationSettingsSection as unknown as React.ComponentType,
    { name: Routes.SETTINGS.NOTIFICATION_SETTINGS_SECTION },
    { state: builder.build() },
    { type: 'socialAI' },
  );
}

/**
 * Renders the "We removed your post" decision screen with the decision its
 * deeplink would carry, plus extra routes for navigation assertions.
 */
export function renderSocialPostDecisionView(
  params: SocialPostDecisionViewParams,
  extraRoutes: ExtraRoute[] = [],
  options: RenderSocialLeaderboardOptions = {},
) {
  const { presetOptions, overrides } = options;
  const builder = initialStateSocialLeaderboard(presetOptions);
  if (overrides) builder.withOverrides(overrides);

  return renderScreenWithRoutes(
    SocialPostDecisionView,
    { name: Routes.SOCIAL.POST_DECISION },
    extraRoutes,
    { state: builder.build() },
    { ...params },
  );
}

/**
 * Renders the appeal form as the initial route, with the params the decision
 * screen's Appeal button passes.
 */
export function renderSocialPostAppealView(
  params: SocialPostAppealViewParams,
  extraRoutes: ExtraRoute[] = [],
  options: RenderSocialLeaderboardOptions = {},
) {
  const { presetOptions, overrides } = options;
  const builder = initialStateSocialLeaderboard(presetOptions);
  if (overrides) builder.withOverrides(overrides);

  return renderScreenWithRoutes(
    SocialPostAppealView,
    { name: Routes.SOCIAL.POST_APPEAL },
    extraRoutes,
    { state: builder.build() },
    { ...params },
  );
}

export interface RenderSocialPostPageOptions
  extends RenderSocialLeaderboardOptions {
  /** Shared comment ID from the `social/post/<commentId>` link. */
  commentId: string;
  /** Author's trader ID from the link's `traderId` query, when present. */
  traderId?: string;
  /** Routes the page may navigate to, for navigation assertions. */
  extraRoutes?: ExtraRoute[];
}

/**
 * Renders the standalone Post page with the linked-profile preset, its
 * compliance gate, and the Profile route as a navigation probe. Pair with
 * `setupLeaderboardApiMock` to choose the fetched post and the block lists.
 */
export function renderSocialPostPage(options: RenderSocialPostPageOptions) {
  const {
    commentId,
    traderId,
    extraRoutes = [],
    presetOptions,
    overrides,
  } = options;
  // The Post page is a Social V1 route, and its analytics only fire when V1 is on.
  let builder = initialStateSocialLeaderboard({
    ...presetOptions,
    linkedSocialProfile: presetOptions?.linkedSocialProfile ?? true,
  }).withRemoteFeatureFlags({
    [SOCIAL_V1_AB_KEY]: SocialV1Variant.Treatment,
  });
  if (overrides) builder = builder.withOverrides(overrides);

  return renderScreenWithRoutes(
    SocialPostPageWithCompliance,
    { name: Routes.SOCIAL.POST_PAGE },
    [{ name: Routes.SOCIAL.V1_PROFILE }, ...extraRoutes],
    { state: builder.build() },
    { commentId, ...(traderId ? { traderId } : {}) },
  );
}

/** Renders the owner profile with the shared linked-profile Redux preset. */
export function renderMyProfileView(
  options: RenderSocialLeaderboardOptions = {},
) {
  const builder = initialStateSocialLeaderboard({
    ...options.presetOptions,
    linkedSocialProfile: true,
  });
  if (options.overrides) builder.withOverrides(options.overrides);

  return renderComponentViewScreen(
    MyProfileView,
    { name: Routes.SOCIAL.MY_PROFILE },
    { state: builder.build() },
  );
}

// ---------------------------------------------------------------------------
// TopTradersView – leaderboard page
// ---------------------------------------------------------------------------

/**
 * Renders `TopTradersView` inside the CV framework (QueryClient + Navigator).
 * Use when the test only needs to assert visible state without navigating away.
 */
export function renderTopTradersView(
  options: RenderSocialLeaderboardOptions = {},
) {
  const { presetOptions, overrides } = options;
  const builder = initialStateSocialLeaderboard(presetOptions);
  if (overrides) builder.withOverrides(overrides);
  const state = builder.build();

  return renderComponentViewScreen(
    TopTradersView,
    { name: Routes.SOCIAL.V0 },
    { state },
  );
}

/**
 * Renders `TopTradersView` with additional routes registered so tests can
 * assert navigation by checking for route probe elements.
 *
 * @param extraRoutes - Routes that the component may navigate to during the
 * test (e.g. PROFILE, TRADING_SIGNALS_SETUP). Each becomes a probe screen
 * with `testID = route-${name}` unless a custom Component is given.
 */
export function renderTopTradersViewWithRoutes(
  extraRoutes: { name: string; Component?: React.ComponentType<object> }[],
  options: RenderSocialLeaderboardOptions = {},
) {
  const { presetOptions, overrides } = options;
  const builder = initialStateSocialLeaderboard(presetOptions);
  if (overrides) builder.withOverrides(overrides);
  const state = builder.build();

  return renderScreenWithRoutes(
    TopTradersView,
    { name: Routes.SOCIAL.V0 },
    extraRoutes,
    { state },
  );
}

/**
 * Renders `TopTradersView` with host-owned props (e.g. `pinnedTypeFilter`,
 * `useV1Filters`) plus extra routes. The Social V1 shell and the legacy
 * Follow Trading home mount the same view with different props; this lets a
 * test exercise those arms without rendering the whole shell.
 */
export function renderTopTradersViewWithProps(
  props: Partial<TopTradersViewProps>,
  extraRoutes: ExtraRoute[] = [],
  options: RenderSocialLeaderboardOptions = {},
) {
  const { presetOptions, overrides } = options;
  const builder = initialStateSocialLeaderboard(presetOptions);
  if (overrides) builder.withOverrides(overrides);
  const state = builder.build();

  const TopTradersViewWithProps = () => <TopTradersView {...props} />;

  return renderScreenWithRoutes(
    TopTradersViewWithProps,
    { name: Routes.SOCIAL.V0 },
    extraRoutes,
    { state },
  );
}

// ---------------------------------------------------------------------------
// Homepage TopTradersSection – "Top traders" carousel entry point
// ---------------------------------------------------------------------------

/** Viewport the homepage scroll context reports to its sections under test. */
export const HOME_SECTION_VIEWPORT_HEIGHT = 800;
export const HOME_SECTION_MEASURED_HEIGHT = 320;

/**
 * Homepage sections only request data once they measure as visible inside the
 * homepage scroll viewport. The RN Jest preset stubs `measureInWindow` with a
 * no-op, so without this the section would sit on its idle skeleton forever.
 * Resolves every measurement as a fully visible section at the top of the
 * viewport. Call in `beforeEach`; restore the returned spy in `afterEach`.
 */
export function stubHomepageSectionMeasurement(): jest.SpyInstance {
  return jest
    .spyOn(View.prototype, 'measureInWindow')
    .mockImplementation(
      (
        callback: (x: number, y: number, width: number, height: number) => void,
      ) => {
        callback(0, 0, 390, HOME_SECTION_MEASURED_HEIGHT);
      },
    );
}

const HOMEPAGE_SECTION_ROUTE = 'HomepageTopTradersSection';

/**
 * Points `ReduxService.store` at the store a view test rendered. Code that
 * runs outside React (a resumed action, `navigateToSocialLeaderboard`) reads
 * the app store through `ReduxService`, so it must see the same state as the
 * rendered tree.
 *
 * @returns A function that puts back the store that was current before. Call
 * it from `afterEach` so later suites on the same Jest worker do not read this
 * test's store.
 */
export function bindReduxServiceToStore(store: unknown): () => void {
  let previousStore: ReduxStore | undefined;
  try {
    previousStore = ReduxService.store;
  } catch {
    previousStore = undefined;
  }
  ReduxService.store = store as ReduxStore;
  return () => {
    if (previousStore) {
      ReduxService.store = previousStore;
    }
  };
}

let restoreHomeTopTradersReduxStore: (() => void) | undefined;

/**
 * Puts back the `ReduxService.store` that was current before the last
 * `renderHomeTopTradersSection` call. Call from `afterEach` so later suites on
 * the same Jest worker do not read this test's store.
 */
export function restoreHomeTopTradersSectionStore(): void {
  restoreHomeTopTradersReduxStore?.();
}

/**
 * Renders the homepage `TopTradersSection` as a navigator screen inside a
 * homepage scroll context with a real viewport, so the section's visibility
 * gate opens and the leaderboard query runs. Registers `extraRoutes` for
 * navigation assertions.
 *
 * Also points `ReduxService.store` at the rendered store: the section's
 * "View all" entry goes through `navigateToSocialLeaderboard`, which reads the
 * onboarding gate and the Social V1 assignment straight from the store.
 * `restoreHomeTopTradersSectionStore` puts the previous store back.
 */
export function renderHomeTopTradersSection(
  extraRoutes: ExtraRoute[] = [],
  options: RenderSocialLeaderboardOptions = {},
) {
  const { presetOptions, overrides } = options;
  const builder = initialStateSocialLeaderboard(presetOptions);
  if (overrides) builder.withOverrides(overrides);
  const state = builder.build();

  const scrollContextValue = {
    subscribeToScroll: () => () => undefined,
    viewportHeight: HOME_SECTION_VIEWPORT_HEIGHT,
    containerScreenY: 0,
    entryPoint: HomepageEntryPoints.HOME_TAB,
    visitId: 1,
    notifySectionViewed: () => undefined,
    getViewedSectionCount: () => 0,
    getVisitMaxDepth: () => -1,
    appSessionId: 'component-view-session',
  };

  const HomeTopTradersSectionScreen = () => (
    <HomepageScrollContext.Provider value={scrollContextValue}>
      <TopTradersSection sectionIndex={0} totalSectionsLoaded={1} />
    </HomepageScrollContext.Provider>
  );

  const result = renderScreenWithRoutes(
    HomeTopTradersSectionScreen,
    { name: HOMEPAGE_SECTION_ROUTE },
    extraRoutes,
    { state },
  );
  restoreHomeTopTradersSectionStore();
  const restoreStore = bindReduxServiceToStore(result.store);
  restoreHomeTopTradersReduxStore = () => {
    restoreHomeTopTradersReduxStore = undefined;
    restoreStore();
  };
  return result;
}

/** Second EVM account for onboarding tests that pick a non-default row. */
export const SECOND_ONBOARDING_EVM_ACCOUNT = {
  id: 'acc-2',
  name: 'Account 2',
  address: '0x0000000000000000000000000000000000000002',
};

const ONBOARDING_ENTROPY_SOURCE_ID = 'wallet1';
const ONBOARDING_WALLET_ID = `entropy:${ONBOARDING_ENTROPY_SOURCE_ID}`;
const ONBOARDING_ACCOUNT_GROUP_ID = `${ONBOARDING_WALLET_ID}/0`;
const SECOND_ONBOARDING_ACCOUNT_GROUP_ID = `${ONBOARDING_WALLET_ID}/1`;

/**
 * Account tree mirroring `AccountsController`: one entropy wallet whose groups
 * hold the EVM accounts. `useLinkableSocialAccounts` reads the groups (not the
 * flat account list) to build its rows, so onboarding needs this slice even
 * though it only ever shows EVM accounts. The default group also holds the
 * Solana account, so its row carries a Solana address the way a multichain
 * wallet does. The Solana account never becomes a row of its own.
 */
const buildOnboardingAccountTree = (
  includeSecondEvmAccount: boolean,
): DeepPartial<AccountTreeControllerState> => ({
  accountTree: {
    wallets: {
      [ONBOARDING_WALLET_ID]: {
        id: ONBOARDING_WALLET_ID,
        type: AccountWalletType.Entropy,
        status: 'ready',
        metadata: { name: 'Wallet 1', entropy: { id: 'wallet1' } },
        groups: {
          [ONBOARDING_ACCOUNT_GROUP_ID]: {
            id: ONBOARDING_ACCOUNT_GROUP_ID,
            type: AccountGroupType.MultichainAccount,
            metadata: {
              name: 'Account 1',
              pinned: false,
              hidden: false,
              lastSelected: 0,
              entropy: { groupIndex: 0 },
            },
            accounts: ['acc-1', 'sol-1'],
          },
          ...(includeSecondEvmAccount
            ? {
                [SECOND_ONBOARDING_ACCOUNT_GROUP_ID]: {
                  id: SECOND_ONBOARDING_ACCOUNT_GROUP_ID,
                  type: AccountGroupType.MultichainAccount,
                  metadata: {
                    name: SECOND_ONBOARDING_EVM_ACCOUNT.name,
                    pinned: false,
                    hidden: false,
                    lastSelected: 0,
                    entropy: { groupIndex: 1 },
                  },
                  accounts: [SECOND_ONBOARDING_EVM_ACCOUNT.id],
                },
              }
            : {}),
        },
      },
    },
  },
  selectedAccountGroup: ONBOARDING_ACCOUNT_GROUP_ID,
});

/**
 * Renders profile onboarding with an EVM account that has a native mainnet
 * balance, plus a Solana account. The balance hooks are EVM-only. Onboarding
 * must mount and list only the EVM account.
 *
 * Seeds `AccountTreeController` because `useLinkableSocialAccounts` reads
 * account groups (the production shape) rather than the flat account list.
 * The HD keyring id matches the wallet entropy id, so this SRP is the primary
 * profile member.
 *
 * Pass `includeSecondEvmAccount` to add a second EVM account after the default,
 * and `initialParams` to open it in a specific mode such as `termsOnly`.
 */
export function renderSocialProfileOnboarding(
  extraRoutes: { name: string; Component?: React.ComponentType<object> }[] = [],
  options: {
    includeSecondEvmAccount?: boolean;
    initialParams?: Record<string, unknown>;
    /** Puts the user in the TSA-1925 treatment, which skips the intro. */
    skipIntro?: boolean;
    /** Puts the user in a specific TSA-1925 variant. Wins over `skipIntro`. */
    variant?: SocialOnboardingVariant;
    /** Turns Social V1 on, so the screen reports its Social analytics events. */
    trackSocialAnalytics?: boolean;
    /** Whether PNA25 is acknowledged. Defaults to `true`; `false` shows the sentence. */
    pna25Acknowledged?: boolean;
    /**
     * When true, renders an entry screen below the onboarding screen on the
     * navigation stack, so `navigation.canGoBack()` returns true inside the
     * onboarding. Required to test the `beforeRemove` path (swipe-to-dismiss
     * and hardware-back dismissal) where React Navigation fires a GO_BACK
     * action without a source, which `getOnboardingExitMethod` maps to
     * SYSTEM_BACK and triggers the X-link cleanup.
     */
    withEntryRoute?: boolean;
  } = {},
) {
  let builder = createStateFixture()
    .withMinimalAccounts()
    .withMinimalKeyringController()
    .withMinimalMainnetNetwork()
    .withOverrides({
      legalNotices: { isPna25Acknowledged: options.pna25Acknowledged ?? true },
    });
  const onboardingVariant =
    options.variant ??
    (options.skipIntro ? SocialOnboardingVariant.Treatment : undefined);
  if (onboardingVariant) {
    builder = builder.withRemoteFeatureFlags({
      [SOCIAL_ONBOARDING_AB_KEY]: onboardingVariant,
    });
  }
  if (options.trackSocialAnalytics) {
    builder = builder.withRemoteFeatureFlags({
      aiSocialLeaderboardEnabled: makeVersionFlag(true),
      [SOCIAL_V1_AB_KEY]: SocialV1Variant.Treatment,
    });
  }
  const state = builder
    .withOverrides({
      engine: {
        backgroundState: {
          PreferencesController: {
            privacyMode: false,
          },
          KeyringController: {
            isUnlocked: true,
            keyrings: [
              {
                type: 'HD Key Tree',
                accounts: ['0x0000000000000000000000000000000000000001'],
                metadata: { id: ONBOARDING_ENTROPY_SOURCE_ID, name: '' },
              },
            ],
          },
          AccountsController: {
            internalAccounts: {
              accounts: {
                'sol-1': {
                  id: 'sol-1',
                  address: 'pXwSggYaFeUryz86UoCs9ugZ4VWoZ7R1U5CVhxYjL61',
                  metadata: {
                    name: 'Solana Account',
                    importTime: 1,
                    keyring: { type: 'Snap Keyring' },
                  },
                  options: {},
                  methods: [],
                  type: SolAccountType.DataAccount,
                  scopes: [SolScope.Mainnet],
                },
                ...(options.includeSecondEvmAccount
                  ? {
                      [SECOND_ONBOARDING_EVM_ACCOUNT.id]: {
                        id: SECOND_ONBOARDING_EVM_ACCOUNT.id,
                        address: SECOND_ONBOARDING_EVM_ACCOUNT.address,
                        metadata: {
                          name: SECOND_ONBOARDING_EVM_ACCOUNT.name,
                          importTime: 2,
                          keyring: { type: 'HD Key Tree' },
                        },
                        options: {},
                        methods: [
                          'personal_sign',
                          'eth_sign',
                          'eth_signTransaction',
                          'eth_signTypedData_v1',
                          'eth_signTypedData_v3',
                          'eth_signTypedData_v4',
                        ],
                        type: 'eip155:eoa',
                        scopes: ['eip155:0'],
                      },
                    }
                  : {}),
              },
            },
          },
          NetworkEnablementController: {
            enabledNetworkMap: {
              eip155: {
                '0x1': true,
              },
            },
          },
          AssetsController: {
            assetsInfo: {
              'eip155:1/slip44:60': { type: 'native', decimals: 18 },
            },
            assetsBalance: {
              'acc-1': {
                'eip155:1/slip44:60': { amount: '1' },
              },
            },
          },
          AccountTreeController: buildOnboardingAccountTree(
            options.includeSecondEvmAccount ?? false,
          ),
        },
      },
    })
    .build();

  if (options.withEntryRoute) {
    // Render an entry screen first so the onboarding sits on top of the stack
    // and navigation.canGoBack() returns true. Required for beforeRemove tests.
    const ONBOARDING_ENTRY = `${Routes.SOCIAL.PROFILE_ONBOARDING}-entry-probe`;
    const OnboardingEntry = () => {
      const nav = useNavigation<AppNavigationProp>();
      useEffect(() => {
        nav.dispatch(
          // oxlint-disable-next-line typescript/no-deprecated -- CommonActions.navigate overload is deprecated in newer RN types but no non-deprecated alternative exists for action creators
          CommonActions.navigate({
            name: Routes.SOCIAL.PROFILE_ONBOARDING,
            params: options.initialParams ?? {},
          }),
        );
      }, [nav]);
      return <Text testID={getRouteProbeTestId(ONBOARDING_ENTRY)} />;
    };
    return renderScreenWithRoutes(
      OnboardingEntry,
      { name: ONBOARDING_ENTRY },
      [
        {
          name: Routes.SOCIAL.PROFILE_ONBOARDING,
          Component:
            // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- required on Linux where TS infers a narrower type
            SocialProfileOnboardingView as unknown as React.ComponentType<object>,
        },
        ...extraRoutes,
      ],
      { state },
    );
  }

  return renderScreenWithRoutes(
    SocialProfileOnboardingView,
    { name: Routes.SOCIAL.PROFILE_ONBOARDING },
    extraRoutes,
    { state },
    options.initialParams,
  );
}

/**
 * Renders the TSA-1925 Variant B gate sheet as a screen, with the tapped
 * action in `initialParams`. Registers `extraRoutes` for navigation assertions.
 * Social V1 is on, so the sheet reports its Social analytics events.
 */
export function renderProfileGateSheet(
  initialParams: { trigger: string; targetUsername?: string },
  extraRoutes: { name: string; Component?: React.ComponentType<object> }[] = [],
  options: { pna25Acknowledged?: boolean } = {},
) {
  const state = createStateFixture()
    .withMinimalAccounts()
    .withMinimalKeyringController()
    .withMinimalMainnetNetwork()
    .withRemoteFeatureFlags({
      [SOCIAL_ONBOARDING_AB_KEY]: SocialOnboardingVariant.ContextualSheet,
      aiSocialLeaderboardEnabled: makeVersionFlag(true),
      [SOCIAL_V1_AB_KEY]: SocialV1Variant.Treatment,
    })
    .withOverrides({
      legalNotices: {
        isPna25Acknowledged: options.pna25Acknowledged ?? true,
      },
    })
    .build();

  return renderScreenWithRoutes(
    ProfileGateSheet,
    { name: Routes.SOCIAL.PROFILE_GATE_SHEET },
    extraRoutes,
    { state },
    initialParams,
  );
}

/**
 * Renders Social V1 with extra routes so copy-trade navigation can be
 * asserted. Wraps the access-restricted modal the compliance gate shows.
 */
export function renderSocialV1ViewWithRoutes(
  extraRoutes: { name: string; Component?: React.ComponentType<object> }[],
  options: RenderSocialLeaderboardOptions = {},
) {
  const { presetOptions, overrides } = options;
  const builder = initialStateSocialLeaderboard({
    ...presetOptions,
    linkedSocialProfile: presetOptions?.linkedSocialProfile ?? true,
  });
  if (overrides) builder.withOverrides(overrides);
  const state = builder.build();

  return renderScreenWithRoutes(
    SocialV1ViewWithCompliance,
    { name: Routes.SOCIAL.V1 },
    extraRoutes,
    { state },
  );
}

export const gifPickerSheetHarness = {
  onSelect: jest.fn(),
  onClose: jest.fn(),
};

function GifPickerSheetHarness() {
  return (
    <GifPickerSheet
      onSelect={gifPickerSheetHarness.onSelect}
      onClose={gifPickerSheetHarness.onClose}
    />
  );
}

/**
 * Renders the composer GIF picker through real Redux flag state.
 * Tests spy on Engine.controllerMessenger for the social GIF actions.
 */
export function renderGifPickerSheet(
  options: RenderSocialLeaderboardOptions = {},
) {
  const { presetOptions, overrides } = options;
  const builder = initialStateSocialLeaderboard(presetOptions);
  if (overrides) builder.withOverrides(overrides);
  const state = builder.build();

  return renderComponentViewScreen(
    GifPickerSheetHarness,
    { name: 'GifPickerSheet' },
    { state },
  );
}

/** Entry route under the markers sheet; visible again once the sheet closes. */
export const SOCIAL_MARKERS_SHEET_ENTRY_ROUTE = 'SocialMarkersSheetEntry';

/**
 * Renders the chart social markers sheet the way a chart marker tap opens it:
 * an entry screen (probe `route-SocialMarkersSheetEntry`) navigates to the
 * sheet with `params`. Closing the sheet pops back to the entry screen. Extra
 * routes (e.g. the position sheet) support navigation assertions.
 */
export function renderSocialMarkersBottomSheet(
  params: SocialMarkersBottomSheetParams,
  extraRoutes: ExtraRoute[] = [],
  options: RenderSocialLeaderboardOptions = {},
) {
  const { presetOptions, overrides } = options;
  const builder = initialStateSocialLeaderboard(presetOptions);
  if (overrides) builder.withOverrides(overrides);

  const SheetEntry = () => {
    const navigation = useNavigation<AppNavigationProp>();
    useEffect(() => {
      navigation.navigate(Routes.SOCIAL.CHART_MARKERS_SHEET, params);
    }, [navigation]);
    return (
      <Text testID={getRouteProbeTestId(SOCIAL_MARKERS_SHEET_ENTRY_ROUTE)}>
        {SOCIAL_MARKERS_SHEET_ENTRY_ROUTE}
      </Text>
    );
  };

  return renderScreenWithRoutes(
    SheetEntry,
    { name: SOCIAL_MARKERS_SHEET_ENTRY_ROUTE },
    [
      {
        name: Routes.SOCIAL.CHART_MARKERS_SHEET,
        Component: SocialMarkersBottomSheet,
      },
      ...extraRoutes,
    ],
    { state: builder.build() },
  );
}
