import '../mocks';
import React from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { KycStep, KycStepStatus } from '@metamask/kyc-controller';
import { Pressable, Text } from 'react-native';
import { act, waitFor, type RenderResult } from '@testing-library/react-native';
import {
  createRouteNameAndParamsProbe,
  createRouteParamsProbe,
  getRouteProbeTestId,
  renderComponentViewScreen,
  renderScreenWithRoutes,
} from '../render';
import { initialStatePredictNext } from '../presets/predictNext';
import { initialStatePredict } from '../presets/predict';
import type { StateFixtureBuilder } from '../stateFixture';
import {
  BOTH_VENUES_PREDICT_CONFIG,
  predictVenueState,
} from '../fixtures/predictNext';
import type {
  DeepPartial,
  ProviderValues,
} from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';
import Engine from '../../../app/core/Engine';
import type { TransactionMeta } from '@metamask/transaction-controller';
import {
  clearPayDepositSessions,
  listPayDepositSessions,
} from '../../../app/components/UI/PredictNext/funding/payDeposit/payDepositSessions';
import { updateBgState } from '../../../app/core/redux/slices/engine';
import { toast } from '@metamask/design-system-react-native';
import {
  ControllerEventToastBridge,
  type ToastRegistration,
} from '../../../app/components/Nav/App/ControllerEventToastBridge';
import Routes from '../../../app/constants/navigation/Routes';
import { useNavigation } from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from '@react-navigation/native-stack';
import type { AppNavigationProp } from '../../../app/core/NavigationService/types';
import { PredictRoot } from '../../../app/components/UI/PredictNext';
import PredictUnavailableModal from '../../../app/components/UI/Predict/views/PredictUnavailableModal';
import {
  recordKalshiOnboardingStatus,
  resetKalshiOnboardingStatusForTesting,
  selectKalshiOnboardingStatusOwner,
} from '../../../app/components/UI/PredictNext/accountReadiness';
import type { KalshiOnboardingState } from '../../../app/components/UI/PredictNext/contracts/v1/onboarding';
import type { PredictConfig } from '../../../app/components/UI/PredictNext/config/predictConfig';
import type { PredictVenueControllerState } from '../../../app/components/UI/PredictNext/implementation/PredictVenueController';
import type { PredictConfiguredVenue } from '../../../app/components/UI/PredictNext/implementation/types';
import { PredictHome } from '../../../app/components/UI/PredictNext/views/PredictHome/PredictHome';
import { PredictEventScreen } from '../../../app/components/UI/PredictNext/views/PredictEvent/PredictEventScreen';
import {
  EventMarketList,
  type EventMarketListProps,
} from '../../../app/components/UI/PredictNext/views/PredictEvent/internal/EventMarketList';
import { PredictFeedScreen } from '../../../app/components/UI/PredictNext/views/PredictFeedScreen/PredictFeedScreen';
import { PredictPortfolioScreen } from '../../../app/components/UI/PredictNext/views/PredictPortfolio/PredictPortfolioScreen';
import { PredictSearchScreen } from '../../../app/components/UI/PredictNext/views/PredictSearch/PredictSearchScreen';
import { PredictDepositScreen } from '../../../app/components/UI/PredictNext/views/PredictDeposit/PredictDepositScreen';
import { PredictDepositScreenTestIds } from '../../../app/components/UI/PredictNext/views/PredictDeposit/PredictDepositScreen.testIds';
import { PredictNextRoutes } from '../../../app/components/UI/PredictNext/navigation/routes';
import { PredictOrderFlowProvider } from '../../../app/components/UI/PredictNext/views/PredictOrderFlow';
import { PredictWithdrawScreen } from '../../../app/components/UI/PredictNext/views/PredictWithdrawFlow';
import PredictKalshiStepUp from '../../../app/components/UI/PredictNext/views/PredictKalshiStepUp/PredictKalshiStepUpScreen';
import { NextVenueProvider } from '../../../app/components/UI/PredictNext/implementation';
import type { PredictVenueId } from '../../../app/components/UI/PredictNext/types';
import type {
  PredictNextStackParamList,
  PredictNextDepositParams,
  PredictNextEventParams,
  PredictNextFeedParams,
  PredictNextPortfolioParams,
  PredictNextSearchParams,
} from '../../../app/components/UI/PredictNext/navigation/types';

/** The Venue a Kalshi-only rollout resolves, which the fixtures describe. */
const DEFAULT_VENUE_ID = 'kalshi' as PredictVenueId;

/** Keep each placeholder open so the caller can assert the number of live deposits. */
export const mockPayDepositLaunch = (prefix: string) => {
  const network = jest
    .spyOn(Engine.context.NetworkController, 'findNetworkClientIdByChainId')
    .mockReturnValue('base-mainnet');
  const controller = jest.mocked(Engine.context.TransactionController);
  const previous = controller.addTransaction.getMockImplementation();
  let nextId = 0;
  clearPayDepositSessions();
  controller.addTransaction.mockClear().mockImplementation(async () => ({
    transactionMeta: { id: `${prefix}-${++nextId}` } as TransactionMeta,
    result: new Promise<string>(() => undefined),
  }));
  return {
    expectSingleLaunch: () => {
      expect(controller.addTransaction.mock.calls).toHaveLength(1);
      expect(
        listPayDepositSessions().map(({ transactionId }) => transactionId),
      ).toEqual([`${prefix}-1`]);
    },
    restore: () => {
      clearPayDepositSessions();
      network.mockRestore();
      controller.addTransaction.mockReset();
      if (previous) {
        controller.addTransaction.mockImplementation(previous);
      }
    },
  };
};

/** Mirrors production wiring: `PredictImplementationSwitch` provides the
 * Active Venue above the stack, and the Order flow provider wraps it. The
 * Withdraw flow is a stack screen, not a provider. */
const withOrderFlow =
  (
    Component: React.ComponentType,
    venueId: PredictVenueId = DEFAULT_VENUE_ID,
  ): React.ComponentType =>
  (props) => (
    <PredictOrderFlowProvider>
      <NextVenueProvider venueId={venueId}>
        <Component {...props} />
      </NextVenueProvider>
    </PredictOrderFlowProvider>
  );

/** KYC is a black box here: the real retry page is unit-tested by
 * KalshiOnboarding and SumSubStep. This probe proves the handoff route and
 * its way back to Home. */
export const KALSHI_KYC_PROBE_NOT_NOW = 'kalshi-kyc-probe-not-now';

const KalshiOnboardingProbe = () => {
  const navigation = useNavigation();
  return (
    <>
      <Text testID={getRouteProbeTestId(PredictNextRoutes.KALSHI_ONBOARDING)} />
      <Pressable
        testID={KALSHI_KYC_PROBE_NOT_NOW}
        onPress={() => navigation.goBack()}
      >
        <Text>Not now</Text>
      </Pressable>
    </>
  );
};

/** The real step-up page, plus a route marker the journey tests can await. */
const KalshiStepUpProbe = () => (
  <>
    <Text testID={getRouteProbeTestId(PredictNextRoutes.KALSHI_STEP_UP)} />
    <PredictKalshiStepUp />
  </>
);

const EventScreen = withOrderFlow(
  PredictEventScreen as unknown as React.ComponentType,
);
const FeedScreen = withOrderFlow(
  PredictFeedScreen as unknown as React.ComponentType<object>,
);
/** The implementation switch provides the resolved Active Venue to the
 * stack's entry screen. */
const homeScreenFor = (
  venueId: PredictVenueId,
  Extra?: React.ComponentType,
) => {
  const Screen = () => (
    <>
      <PredictHome />
      {Extra ? <Extra /> : null}
    </>
  );
  return withOrderFlow(Screen, venueId);
};

const HomeScreen = homeScreenFor(DEFAULT_VENUE_ID);
const PortfolioScreen = withOrderFlow(
  PredictPortfolioScreen as unknown as React.ComponentType<object>,
);
const SearchScreen = withOrderFlow(
  PredictSearchScreen as unknown as React.ComponentType<object>,
);
const WithdrawScreen = withOrderFlow(
  PredictWithdrawScreen as unknown as React.ComponentType<object>,
);

/**
 * Where `GeolocationController` places the user: `{ country: 'PT' }`,
 * `{ country: 'US', region: 'UT' }`. Without it the location is unknown and
 * no Venue location rule blocks anything.
 */
export interface PredictNextGeolocation {
  country: string;
  region?: string;
}

const withGeolocation = (
  fixture: StateFixtureBuilder,
  geolocation: PredictNextGeolocation | undefined,
) =>
  geolocation
    ? fixture.withOverrides({
        engine: {
          backgroundState: {
            GeolocationController: {
              location: geolocation.region
                ? `${geolocation.country}-${geolocation.region}`
                : geolocation.country,
              country: geolocation.country,
              region: geolocation.region ?? null,
              status: 'complete',
            },
          },
        },
      })
    : fixture;

const PredictRootParamsProbe = createRouteParamsProbe(Routes.PREDICT.ROOT);
const PayConfirmationProbe = createRouteNameAndParamsProbe(
  Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
);
const OrderDepositProbe = createRouteParamsProbe(PredictNextRoutes.DEPOSIT);
const OrderFlowDestination = createNativeStackNavigator();

/** Registers the nested confirmation so opening Predict alone is not a Pay launch. */
const PredictRootOrderFlowDestination = (): React.JSX.Element => (
  <>
    <PredictRootParamsProbe />
    <OrderFlowDestination.Navigator screenOptions={{ headerShown: false }}>
      <OrderFlowDestination.Screen
        name={PredictNextRoutes.KALSHI_ONBOARDING}
        component={KalshiOnboardingProbe}
      />
      <OrderFlowDestination.Screen
        name={PredictNextRoutes.DEPOSIT}
        component={OrderDepositProbe}
      />
      <OrderFlowDestination.Screen
        name={Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS}
        component={PayConfirmationProbe}
      />
    </OrderFlowDestination.Navigator>
  </>
);

interface HomeKalshiAccount {
  step: KycStep;
  status: KycStepStatus | null;
  onboardingStatus?: KalshiOnboardingState;
  canReadStatus?: boolean;
}

const readyKalshiAccount: HomeKalshiAccount = {
  step: 'decision',
  status: 'approved',
  onboardingStatus: 'active',
};

export const PREDICT_KALSHI_KEYRING_ID = 'predict-kalshi-keyring';

const homeKalshiAccountOverrides = (
  account: HomeKalshiAccount,
): DeepPartial<RootState> => ({
  engine: {
    backgroundState: {
      VendorOnboardingController: {
        vendors: {
          kalshi: { step: { id: account.step }, status: account.status },
        },
      },
      KeyringController: {
        keyrings: [
          {
            type: 'HD Key Tree',
            accounts: [],
            metadata: { id: PREDICT_KALSHI_KEYRING_ID },
          },
        ],
        ...(account.canReadStatus ? { isUnlocked: true } : {}),
      },
      ...(account.canReadStatus
        ? { AuthenticationController: { isSignedIn: true } }
        : {}),
    },
  },
});

// Home's onboarding read lives outside Redux; clear it between renders in
// different tests just like the component-view Redux and query stores.
beforeEach(resetKalshiOnboardingStatusForTesting);

/** The Redux overrides of a trade-ready Kalshi account, for a renderer
 * that builds its own state. Pair with {@link recordKalshiOnboardingFor}. */
export const readyKalshiAccountOverrides = (): DeepPartial<RootState> =>
  homeKalshiAccountOverrides({ ...readyKalshiAccount, canReadStatus: true });

/**
 * Records Predict's onboarding read for the wallet `state` holds, as Home's
 * read would: under its primary keyring. Defaults to a trade-ready account.
 */
export const recordKalshiOnboardingFor = (
  state: DeepPartial<RootState>,
  onboardingStatus:
    | KalshiOnboardingState
    | undefined = readyKalshiAccount.onboardingStatus,
): void =>
  recordKalshiOnboardingStatus(
    selectKalshiOnboardingStatusOwner(state as RootState),
    onboardingStatus,
  );

export const withOrderAccount = (
  fixture: StateFixtureBuilder,
  account = readyKalshiAccount,
): ReturnType<StateFixtureBuilder['build']> => {
  const state = fixture
    .withOverrides(homeKalshiAccountOverrides(account))
    .build();
  if (account.onboardingStatus) {
    recordKalshiOnboardingFor(state, account.onboardingStatus);
  }
  return state;
};

/**
 * The Order Flow over a probe screen, with the Predict root route registered
 * as a nested navigator for the sheet's ways out of the PredictNext stack.
 */
export const renderPredictOrderFlow = (
  Component: React.ComponentType,
  {
    remoteFeatureFlags = {},
    predictConfig,
    venueState,
    queryClient,
    geolocation,
    kalshiAccount = readyKalshiAccount,
    // Order journeys need a signed-in account to quote and submit buys.
    isSignedIn = true,
  }: {
    isSignedIn?: boolean;
    kalshiAccount?: HomeKalshiAccount;
    remoteFeatureFlags?: Record<string, unknown>;
    predictConfig?: PredictConfig;
    venueState?: Partial<PredictVenueControllerState>;
    /** A caller-owned client, for tests that seed or watch the cache. */
    queryClient?: QueryClient;
    geolocation?: PredictNextGeolocation;
  } = {},
): ReturnType<typeof renderScreenWithRoutes> =>
  renderScreenWithRoutes(
    withOrderFlow(Component),
    { name: PredictNextRoutes.HOME },
    [{ name: Routes.PREDICT.ROOT, Component: PredictRootOrderFlowDestination }],
    {
      state: withOrderAccount(
        withGeolocation(
          initialStatePredictNext().withRemoteFeatureFlags({
            ...remoteFeatureFlags,
            ...(predictConfig ? { predictConfig } : {}),
          }),
          geolocation,
        ).withOverrides({
          engine: {
            backgroundState: {
              AuthenticationController: { isSignedIn },
              ...(venueState
                ? {
                    PredictVenueController: {
                      venueSelectionPreference: null,
                      lastActiveVenue: null,
                      sessionDefault: null,
                      ...venueState,
                    },
                  }
                : {}),
            },
          },
        }),
        kalshiAccount,
      ),
    },
    undefined,
    queryClient,
  );

export const renderPredictNext = (
  privacyMode = false,
  {
    venueId = DEFAULT_VENUE_ID,
    remoteFeatureFlags = {},
    flagsLoaded = false,
    queryClient,
    geolocation,
    kalshiAccount = readyKalshiAccount,
    extra,
  }: {
    venueId?: PredictVenueId;
    remoteFeatureFlags?: Record<string, unknown>;
    flagsLoaded?: boolean;
    /** A caller-owned client, for tests that warm or refetch the cache. */
    queryClient?: QueryClient;
    geolocation?: PredictNextGeolocation;
    kalshiAccount?: HomeKalshiAccount;
    /** A consumer mounted beside Home under the same store and query client. */
    extra?: React.ComponentType;
  } = {},
): ReturnType<typeof renderScreenWithRoutes> => {
  const fixture = initialStatePredictNext(privacyMode)
    .withRemoteFeatureFlags(remoteFeatureFlags)
    .withOverrides(homeKalshiAccountOverrides(kalshiAccount));

  return renderScreenWithRoutes(
    extra
      ? homeScreenFor(venueId, extra)
      : venueId === DEFAULT_VENUE_ID
        ? HomeScreen
        : homeScreenFor(venueId),
    { name: PredictNextRoutes.HOME },
    [
      { name: PredictNextRoutes.FEED, Component: FeedScreen },
      { name: PredictNextRoutes.EVENT, Component: EventScreen },
      { name: PredictNextRoutes.PORTFOLIO, Component: PortfolioScreen },
      { name: PredictNextRoutes.SEARCH, Component: SearchScreen },
      { name: PredictNextRoutes.DEPOSIT },
      { name: PredictNextRoutes.WITHDRAW, Component: WithdrawScreen },
      {
        name: PredictNextRoutes.KALSHI_ONBOARDING,
        Component: KalshiOnboardingProbe,
      },
      {
        name: PredictNextRoutes.KALSHI_STEP_UP,
        Component: KalshiStepUpProbe,
      },
      // The MetaMask Pay deposit screen, a probe here.
      { name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS },
      // A probe: Home never leaves Predict for the app's Explore tab.
      { name: Routes.TRENDING_VIEW },
    ],
    {
      state: (() => {
        const state = withGeolocation(fixture, geolocation).build();
        if (kalshiAccount.onboardingStatus !== undefined) {
          recordKalshiOnboardingFor(state, kalshiAccount.onboardingStatus);
        }
        const flagState =
          state.engine?.backgroundState?.RemoteFeatureFlagController;
        if (flagsLoaded && flagState) {
          flagState.cacheTimestamp = Date.now();
        }
        return state;
      })(),
    },
    undefined,
    queryClient,
  );
};

export const renderPredictSearchScreen = (
  initialParams: PredictNextSearchParams,
) =>
  renderScreenWithRoutes(
    SearchScreen,
    { name: PredictNextRoutes.SEARCH },
    [
      { name: PredictNextRoutes.HOME, Component: HomeScreen },
      { name: PredictNextRoutes.EVENT, Component: EventScreen },
    ],
    { state: initialStatePredictNext().build() },
    { ...initialParams },
  );

export const renderPredictEventScreen = (
  initialParams: PredictNextEventParams,
  {
    remoteFeatureFlags = {},
    privacyMode = false,
    queryClient,
    theme,
  }: {
    remoteFeatureFlags?: Record<string, unknown>;
    privacyMode?: boolean;
    queryClient?: QueryClient;
    theme?: ProviderValues['theme'];
  } = {},
) => {
  const showToast = jest.mocked(toast);
  showToast.mockClear();

  const view = renderScreenWithRoutes(
    EventScreen,
    { name: PredictNextRoutes.EVENT },
    [{ name: PredictNextRoutes.HOME, Component: HomeScreen }],
    {
      state: withOrderAccount(
        initialStatePredictNext(privacyMode).withRemoteFeatureFlags(
          remoteFeatureFlags,
        ),
      ),
      theme,
    },
    { ...initialParams },
    queryClient,
  );

  return { ...view, showToast };
};

/** Exercises the screen-local list without mounting the Event Screen owner. */
export const renderEventMarketList = (
  props: EventMarketListProps,
  {
    privacyMode = false,
    queryClient,
  }: {
    privacyMode?: boolean;
    queryClient?: QueryClient;
  } = {},
) => {
  const handle = React.createRef<{
    updateProps: (next: EventMarketListProps) => void;
  }>();
  const List = () => {
    const [currentProps, setProps] = React.useState(props);
    React.useImperativeHandle(handle, () => ({ updateProps: setProps }), []);
    return <EventMarketList {...currentProps} />;
  };
  const view = renderComponentViewScreen(
    List,
    { name: PredictNextRoutes.EVENT },
    { state: initialStatePredictNext(privacyMode).build() },
    undefined,
    queryClient,
  );

  return {
    ...view,
    updateProps: (next: EventMarketListProps) =>
      handle.current?.updateProps(next),
  };
};

export const renderPredictPortfolioScreen = (
  initialParams: PredictNextPortfolioParams,
  privacyMode = false,
  queryClient?: QueryClient,
  remoteFeatureFlags: Record<string, unknown> = {},
) =>
  renderScreenWithRoutes(
    PortfolioScreen,
    { name: PredictNextRoutes.PORTFOLIO },
    [
      { name: PredictNextRoutes.HOME, Component: HomeScreen },
      { name: PredictNextRoutes.EVENT, Component: EventScreen },
      { name: PredictNextRoutes.DEPOSIT },
      { name: PredictNextRoutes.WITHDRAW, Component: WithdrawScreen },
    ],
    {
      state: initialStatePredictNext(privacyMode)
        .withRemoteFeatureFlags(remoteFeatureFlags)
        .build(),
    },
    { ...initialParams },
    queryClient,
  );

export const renderPredictFeedScreen = (
  initialParams: PredictNextFeedParams,
  {
    remoteFeatureFlags = {},
    queryClient,
  }: {
    remoteFeatureFlags?: Record<string, unknown>;
    queryClient?: QueryClient;
  } = {},
) =>
  renderScreenWithRoutes(
    FeedScreen,
    { name: PredictNextRoutes.FEED },
    [
      { name: PredictNextRoutes.HOME, Component: HomeScreen },
      { name: PredictNextRoutes.EVENT, Component: EventScreen },
    ],
    {
      state: withOrderAccount(
        initialStatePredictNext().withRemoteFeatureFlags(remoteFeatureFlags),
      ),
    },
    { ...initialParams },
    queryClient,
  );

/**
 * Stands in for the wallet's bottom-sheet confirmation, which the app root
 * registers: it closes at once, as it does once the user confirms or
 * rejects, and the wallet's answer comes from the mocked
 * `TransactionController.addTransaction`.
 */
const ConfirmationSheetProbe = () => {
  const navigation = useNavigation();
  React.useEffect(() => {
    navigation.goBack();
  }, [navigation]);
  return null;
};

/**
 * Waits for the deposit sheet host to unmount (its onClose runs after the
 * cancel/report settles), so the in-session transfer pipeline cannot leak
 * into the next test. Hidden elements still count while the host is mounted,
 * hence includeHiddenElements.
 */
export const waitForDepositSheetClosed = async (
  view: Pick<RenderResult, 'queryByTestId'>,
): Promise<void> => {
  await waitFor(() =>
    expect(
      view.queryByTestId(PredictDepositScreenTestIds.IN_PROGRESS_CONTINUE, {
        includeHiddenElements: true,
      }),
    ).not.toBeOnTheScreen(),
  );
};

/**
 * The Kalshi deposit screen, opened from a Home probe as Home opens it, so
 * leaving the screen lands back on that probe. Feed its Venue catalog through
 * {@link configurePredictNextCatalog}.
 */
export const renderPredictDepositScreen = (
  params: PredictNextDepositParams,
  {
    queryClient,
    withoutWallet,
    remoteFeatureFlags,
  }: {
    queryClient?: QueryClient;
    withoutWallet?: boolean;
    remoteFeatureFlags?: Record<string, unknown>;
  } = {},
) => {
  const HomeProbe = () => {
    const navigation =
      useNavigation<NativeStackNavigationProp<PredictNextStackParamList>>();
    React.useEffect(() => {
      navigation.navigate(PredictNextRoutes.DEPOSIT, params);
    }, [navigation]);
    return <Text testID={getRouteProbeTestId(PredictNextRoutes.HOME)} />;
  };
  const preset = initialStatePredictNext();
  const state = remoteFeatureFlags
    ? preset.withRemoteFeatureFlags(remoteFeatureFlags).build()
    : preset.build();
  if (
    remoteFeatureFlags &&
    state.engine?.backgroundState?.RemoteFeatureFlagController
  ) {
    state.engine.backgroundState.RemoteFeatureFlagController.cacheTimestamp =
      Date.now();
  }
  return renderScreenWithRoutes(
    HomeProbe,
    { name: PredictNextRoutes.HOME },
    [
      { name: PredictNextRoutes.DEPOSIT, Component: PredictDepositScreen },
      {
        name: Routes.CONFIRMATION_REQUEST_MODAL,
        Component: ConfirmationSheetProbe,
      },
      {
        name: PredictNextRoutes.KALSHI_ONBOARDING,
        Component: KalshiOnboardingProbe,
      },
      {
        name: PredictNextRoutes.KALSHI_STEP_UP,
        Component: KalshiStepUpProbe,
      },
    ],
    {
      state: withoutWallet
        ? {
            ...state,
            engine: {
              ...state.engine,
              backgroundState: {
                ...state.engine?.backgroundState,
                AccountsController: {
                  internalAccounts: { accounts: {}, selectedAccount: '' },
                },
              },
            },
          }
        : state,
    },
    undefined,
    queryClient,
  );
};

const PREDICT_ENTRY_POINT_ROUTE = 'PredictEntryPointProbe';

export interface RenderPredictRootOptions {
  /** The whole `predictConfig` flag; a partial value parses as the default. */
  predictConfig: PredictConfig;
  venueState?: Partial<PredictVenueControllerState>;
  /** Extra remote flags, such as `predictHomeRedesign`. */
  remoteFeatureFlags?: Record<string, unknown>;
  /** Seeds a trade-ready Kalshi account in the built state. */
  readyKalshi?: boolean;
  isSignedIn?: boolean;
  /**
   * Params an entry point navigates to the `Predict` route with. They are
   * passed by navigating, not as `initialParams`, which the router would
   * merge back into every later navigation to the route.
   */
  entryParams?: Record<string, unknown>;
  /** Replaces the built state, for a remount over a previous render's store. */
  state?: DeepPartial<RootState>;
  /** Where `GeolocationController` places the user. */
  geolocation?: PredictNextGeolocation;
  /** A caller-owned client, for tests that warm or read the cache. */
  queryClient?: QueryClient;
}

/**
 * Mounts the real root `Predict` route, as `MainNavigator` registers it, so
 * the legacy and PredictNext stacks both mount through the implementation
 * switch. The state carries the legacy Predict baseline as well, because the
 * legacy branch renders the unchanged Polymarket home.
 */
export const renderPredictRoot = ({
  predictConfig,
  venueState = {},
  remoteFeatureFlags = {},
  readyKalshi = false,
  isSignedIn,
  entryParams,
  state,
  geolocation,
  queryClient,
}: RenderPredictRootOptions) => {
  const fixture = withGeolocation(
    initialStatePredict()
      .withRemoteFeatureFlags({ ...remoteFeatureFlags, predictConfig })
      .withOverrides({
        engine: {
          backgroundState: {
            ...(isSignedIn !== undefined
              ? { AuthenticationController: { isSignedIn } }
              : {}),
            PredictVenueController: {
              venueSelectionPreference: null,
              lastActiveVenue: null,
              sessionDefault: null,
              ...venueState,
            },
          },
        },
      } as DeepPartial<RootState>),
    geolocation,
  );
  const providerValues = {
    state:
      state ??
      fixture
        .withOverrides(
          readyKalshi ? homeKalshiAccountOverrides(readyKalshiAccount) : {},
        )
        .build(),
  };
  if (!state && readyKalshi) {
    recordKalshiOnboardingFor(providerValues.state);
  }
  if (!entryParams) {
    return renderComponentViewScreen(
      PredictRoot,
      { name: Routes.PREDICT.ROOT },
      providerValues,
      undefined,
      queryClient,
    );
  }
  const EntryPoint = () => {
    const navigation = useNavigation<AppNavigationProp>();
    React.useEffect(() => {
      navigation.navigate(Routes.PREDICT.ROOT, entryParams as never);
    }, [navigation]);
    return null;
  };
  return renderScreenWithRoutes(
    EntryPoint,
    { name: PREDICT_ENTRY_POINT_ROUTE },
    [{ name: Routes.PREDICT.ROOT, Component: PredictRoot }],
    providerValues,
    undefined,
    queryClient,
  );
};

/** Mounted only while `Routes.PREDICT.MODALS.ROOT` is in the navigation stack. */
export const PREDICT_MODALS_ROUTE_PROBE_TEST_ID =
  'predict-modals-root-route-probe';

const RegionBlockModalStack = (): React.JSX.Element => {
  const ModalStack = createNativeStackNavigator();
  return (
    <>
      <Text testID={PREDICT_MODALS_ROUTE_PROBE_TEST_ID} />
      <ModalStack.Navigator>
        <ModalStack.Screen
          name={Routes.PREDICT.MODALS.UNAVAILABLE}
          component={PredictUnavailableModal}
        />
      </ModalStack.Navigator>
    </>
  );
};

const PredictRootWithRegionBlock = (): React.JSX.Element => {
  const navigation = useNavigation<AppNavigationProp>();
  React.useEffect(() => {
    navigation.navigate(Routes.PREDICT.MODALS.ROOT, {
      screen: Routes.PREDICT.MODALS.UNAVAILABLE,
    });
  }, [navigation]);
  return <PredictRoot />;
};

export interface RenderPredictRootWithRegionBlockOptions {
  predictConfig: PredictConfig;
  venueState?: Partial<PredictVenueControllerState>;
  /** Params the Predict root route was opened with, such as a legacy link entry. */
  rootParams?: Record<string, unknown>;
}

/**
 * Mounts the real root `Predict` route in the legacy home with the legacy
 * region-block sheet opened over it, as `PredictModals` does in the app.
 */
export const renderPredictRootWithRegionBlock = ({
  predictConfig,
  venueState = {},
  rootParams,
}: RenderPredictRootWithRegionBlockOptions): ReturnType<
  typeof renderScreenWithRoutes
> => {
  const overrides: DeepPartial<RootState> = {
    engine: {
      backgroundState: {
        PredictVenueController: {
          venueSelectionPreference: null,
          lastActiveVenue: null,
          sessionDefault: null,
          ...venueState,
        },
      },
    },
  };
  const state = initialStatePredict()
    .withRemoteFeatureFlags({ predictConfig })
    .withOverrides(overrides)
    .build();

  return renderScreenWithRoutes(
    PredictRootWithRegionBlock,
    { name: Routes.PREDICT.ROOT },
    [
      {
        name: Routes.PREDICT.MODALS.ROOT,
        Component: RegionBlockModalStack,
      },
    ],
    { state },
    rootParams,
  );
};

export interface RenderPredictToastShellOptions {
  /** Hook returning the `ControllerEventToastBridge` registrations to mount. */
  useRegistrations: () => ToastRegistration[];
  /** Screen or probe element mounted next to the toast bridge. */
  screen: React.ReactNode;
  venue?: PredictConfiguredVenue;
  name?: string;
}

/**
 * Mounts `ControllerEventToastBridge` alongside a screen with both Predict
 * venues enabled, returning helpers to switch Active Venue and inspect emitted
 * toasts from the design-system `toast()` stub.
 */
export const renderPredictToastShell = ({
  useRegistrations,
  screen: screenContent,
  venue = 'kalshi',
  name = 'PredictNotificationsProbe',
}: RenderPredictToastShellOptions) => {
  const showToast = jest.mocked(toast);
  showToast.mockClear();

  const PredictToasts = () => {
    const registrations = useRegistrations();
    return <ControllerEventToastBridge registrations={registrations} />;
  };

  const AppShell = (): React.JSX.Element => (
    <>
      <PredictToasts />
      {screenContent}
    </>
  );

  const engine = Engine as unknown as { state: Record<string, unknown> };
  const originalEngineState = engine.state;
  const view = renderComponentViewScreen(
    AppShell,
    { name },
    {
      state: withOrderAccount(
        initialStatePredict()
          .withRemoteFeatureFlags({
            predictConfig: BOTH_VENUES_PREDICT_CONFIG,
          })
          .withOverrides({
            engine: {
              backgroundState: {
                AuthenticationController: { isSignedIn: true },
                PredictVenueController: predictVenueState(venue),
              },
            },
          }),
      ),
    },
  );

  const selectVenue = (nextVenue: PredictConfiguredVenue) => {
    act(() => {
      engine.state = {
        ...engine.state,
        PredictVenueController: predictVenueState(nextVenue),
      };
      view.store.dispatch(updateBgState({ key: 'PredictVenueController' }));
    });
  };

  const toastLabels = (): string[][] =>
    showToast.mock.calls.map(([{ title, description }]) =>
      [title, description].filter(
        (label): label is string => typeof label === 'string',
      ),
    );

  const toastTitles = (): string[] => toastLabels().map((labels) => labels[0]);

  return {
    ...view,
    showToast,
    selectVenue,
    toastLabels,
    toastTitles,
    restoreEngineState: () => {
      engine.state = originalEngineState;
    },
  };
};
