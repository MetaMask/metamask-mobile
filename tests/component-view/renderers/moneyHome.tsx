import '../mocks';
import type { KycSessionStatus } from '@metamask/kyc-controller';
import Engine from '../../../app/core/Engine';
import ReduxService, { type ReduxStore } from '../../../app/core/redux';
import type { DeepPartial } from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';
import { VBA_KYC_VENDOR } from '../../../app/components/UI/Ramp/Views/VirtualBankAccount/constants';
import MoneyHomeView from '../../../app/components/UI/Money/Views/MoneyHomeView';
import Routes from '../../../app/constants/navigation/Routes';
import VbaOnboardingNavigator from '../../../app/components/UI/Ramp/Views/VirtualBankAccount/VbaOnboardingNavigator';
import {
  createComponentViewQueryClient,
  renderScreenWithRoutes,
} from '../render';
import { initialStateVba, VBA_TEST_MONEY_ADDRESS } from '../presets/vba';
import { initialStateMoney, MONEY_ACCOUNT_ADDRESS } from '../presets/money';
import { MoneyModalStack } from '../../../app/components/UI/Money/routes';
import { IS_MONEY_MFA_ENABLED_FLAG_NAME } from '../../../app/lib/Money/feature-flags';
import { FeatureFlagNames } from '../../../app/constants/featureFlags';
import { MoneyAccountBalanceServiceQueryKeys } from '../../../app/components/UI/Money/queryKeys';
import MoneyEarningsView from '../../../app/components/UI/Money/Views/MoneyEarningsView';
import { getMoneyAccountBalanceQueryKey } from '../../../app/components/UI/Money/utils/moneyAccountBalanceQueryKey';

/** KYC `finalStatus` values the Money home card splits. */
export type MoneyHomeVbaKycFinalStatus = 'retry' | 'rejected' | 'approved';

export interface RenderMoneyHomeVbaCardOptions {
  /**
   * MoonPay customer abilities already in `RampsController` state. Leave it
   * out to start with none loaded, as after an app restart.
   */
  vbaCustomerAbilities?: unknown;
  /** Resolve the Money balance boundary with a funded balance. */
  fundedMoneyAccount?: boolean;
}

export interface RenderMoneyHomeSrpBackupBannerOptions {
  /** Version-gated SRP backup banner flag value. */
  featureFlagEnabled?: boolean;
  /** Persisted dismissal value present before the screen mounts. */
  dismissed?: boolean;
  /** Primary Money account shape used by real selectors. */
  accountType?: 'mnemonic' | 'mpc' | 'missing';
  /** Canonical balance boundary state. */
  balance?: 'funded' | 'zero' | 'loading';
  /** Seedless onboarding vault presence. */
  socialLogin?: boolean;
}

/**
 * Stored UKYC session. `retryReasons` is not on {@link KycSessionStatus} yet;
 * a proof-of-address retry still arrives with `poa_resubmit`.
 */
type MoneyHomeKycSession = KycSessionStatus & {
  retryReasons?: readonly ['poa_resubmit'];
};

let restoreMoneyHomeStore: (() => void) | undefined;
let restoreMoneyHomeKycState: (() => void) | undefined;
let restoreMoneyHomeEngineCall: (() => void) | undefined;

/**
 * Puts back the Engine `KycController.state` from before the last Money home
 * render, and the previous `ReduxService.store` when one already existed.
 *
 * When no store existed before the render, the last test store stays.
 * `ReduxService` cannot clear a store.
 *
 * Registered automatically below, including when a test throws. Safe to call
 * again: a second call is a no-op.
 */
export function restoreMoneyHomeTestState(): void {
  restoreMoneyHomeStore?.();
  restoreMoneyHomeKycState?.();
  restoreMoneyHomeKycState = undefined;
  restoreMoneyHomeEngineCall?.();
  restoreMoneyHomeEngineCall = undefined;
}

// Jest evaluates this module once per test file. Registering here covers every
// spec that imports the renderer, so a caller cannot forget the restore.
afterEach(() => {
  restoreMoneyHomeTestState();
});

const bindMoneyHomeStore = (store: ReduxStore): void => {
  restoreMoneyHomeStore?.();
  let previousStore: ReduxStore | undefined;
  try {
    previousStore = ReduxService.store;
  } catch {
    previousStore = undefined;
  }
  ReduxService.store = store;
  restoreMoneyHomeStore = (): void => {
    restoreMoneyHomeStore = undefined;
    // When no store existed, the last test store stays. ReduxService
    // cannot clear a store.
    if (previousStore) {
      ReduxService.store = previousStore;
    }
  };
};

const buildSession = (
  finalStatus: MoneyHomeVbaKycFinalStatus,
): MoneyHomeKycSession => ({
  id: 'session-1',
  externalUserId: 'user-1',
  vendor: VBA_KYC_VENDOR,
  vendorStatus: finalStatus,
  finalStatus,
  kycStatus: finalStatus,
  ...(finalStatus === 'retry'
    ? { retryReasons: ['poa_resubmit'] as const }
    : {}),
});

const ENABLED_FLAG = { enabled: true, minimumVersion: '0.0.0' };

// 25 mUSD, so Transfer is enabled.
const MONEY_HOME_BALANCE = {
  totalBalance: '25000000',
  vmusdValueInMusd: '25000000',
  musdBalance: '0',
  source: 'api',
  usedFallback: false,
};

const ZERO_MONEY_HOME_BALANCE = {
  ...MONEY_HOME_BALANCE,
  totalBalance: '0',
  vmusdValueInMusd: '0',
};

const buildMoneyHomeState = (
  backgroundState: Record<string, unknown> = {},
  remoteFeatureFlags: Record<string, unknown> = {},
  userState: Record<string, unknown> = {},
): DeepPartial<RootState> =>
  initialStateVba()
    .withRemoteFeatureFlags({
      // Defaults on. Leaving it on subscribes to the accelerometer, which the
      // view-test sensor mock does not provide.
      earnMoneyCardTiltAnimationEnabled: {
        enabled: false,
        minimumVersion: '0.0.0',
      },
      earnMoneyCardFlipAnimationEnabled: {
        enabled: false,
        minimumVersion: '0.0.0',
      },
      moneyAccountMoneySrpBackUpBannerEnabled: ENABLED_FLAG,
      ...remoteFeatureFlags,
    })
    .withOverrides({
      user: userState,
      engine: {
        backgroundState: {
          ...backgroundState,
          // Money home reads token balances for the card section. sortAssets
          // throws when PreferencesController.tokenSortConfig is missing.
          PreferencesController: {
            tokenSortConfig: {
              key: 'tokenFiatAmount',
              order: 'dsc',
              sortCallback: 'stringNumeric',
            },
          },
        },
      },
    } as unknown as DeepPartial<RootState>)
    .build();

const mockMoneyHomeBalance = (
  balance: RenderMoneyHomeSrpBackupBannerOptions['balance'] = 'funded',
): void => {
  const engineCall = jest.spyOn(
    Engine.controllerMessenger,
    'call',
  ) as unknown as jest.Mock;
  const baseEngineCall = engineCall.getMockImplementation();
  restoreMoneyHomeEngineCall?.();
  restoreMoneyHomeEngineCall = (): void => {
    if (baseEngineCall) {
      engineCall.mockImplementation(baseEngineCall);
    }
  };
  engineCall.mockImplementation((action: string, ...args: unknown[]) => {
    if (
      action === MoneyAccountBalanceServiceQueryKeys.FETCH_BALANCE_WITH_FALLBACK
    ) {
      if (balance === 'loading') {
        return new Promise(() => undefined);
      }
      return Promise.resolve(
        balance === 'zero' ? ZERO_MONEY_HOME_BALANCE : MONEY_HOME_BALANCE,
      );
    }
    return baseEngineCall?.(action, ...args);
  });
};

/** Money home with a funded primary mnemonic account eligible for the SRP backup banner. */
export function renderMoneyHomeSrpBackupBanner(
  options: RenderMoneyHomeSrpBackupBannerOptions = {},
): ReturnType<typeof renderScreenWithRoutes> {
  const accountType = options.accountType ?? 'mnemonic';
  const backgroundState = {
    ...(options.socialLogin
      ? { SeedlessOnboardingController: { vault: 'test-seedless-vault' } }
      : {}),
    ...(accountType === 'mpc'
      ? {
          MoneyAccountController: {
            moneyAccounts: {
              'money-account-mpc': {
                id: 'money-account-mpc',
                address: VBA_TEST_MONEY_ADDRESS,
                type: 'eip155:eoa',
                scopes: [],
                methods: [],
                options: {
                  entropy: { type: 'mpc' },
                  exportable: false,
                },
              },
            },
            defaultMoneyAccountId: 'money-account-mpc',
          },
        }
      : {}),
    ...(accountType === 'missing'
      ? {
          KeyringController: {
            isUnlocked: true,
            keyrings: [],
          },
          MoneyAccountController: { defaultMoneyAccountId: null },
        }
      : {}),
  };
  const state = buildMoneyHomeState(
    backgroundState,
    {
      moneyAccountMoneySrpBackUpBannerEnabled: {
        enabled: options.featureFlagEnabled ?? true,
        minimumVersion: '0.0.0',
      },
    },
    {
      seedphraseBackedUp: false,
      moneyAccountSrpBackupBannerDismissed: options.dismissed ?? false,
    },
  );
  mockMoneyHomeBalance(options.balance);

  const view = renderScreenWithRoutes(
    MoneyHomeView,
    { name: Routes.MONEY.HOME },
    [
      { name: Routes.RAMP.VBA_ONBOARDING, Component: VbaOnboardingNavigator },
      { name: Routes.SET_PASSWORD_FLOW.ROOT },
    ],
    { state },
  );
  bindMoneyHomeStore(view.store);
  return view;
}

/**
 * Money home for an eligible VBA user whose stored KYC session has
 * `finalStatus`. The VBA onboarding navigator is registered so the card CTA
 * can reset onto it.
 *
 * @param finalStatus - Persisted KYC session outcome. `retry` also stores
 * `retryReasons: ['poa_resubmit']`.
 * @param options - Extra controller state for the render.
 * @returns The rendered Money home screen and its store.
 */
export function renderMoneyHomeVbaCard(
  finalStatus: MoneyHomeVbaKycFinalStatus,
  options: RenderMoneyHomeVbaCardOptions = {},
): ReturnType<typeof renderScreenWithRoutes> {
  const sessionStatus = buildSession(finalStatus);
  const state = buildMoneyHomeState({
    KycController: {
      sessionStatus,
      providerFlowStatus: 'submitted',
    },
    RampsController: {
      vbaCustomerAbilities: options.vbaCustomerAbilities ?? null,
    },
  });

  const kycController = Engine.context.KycController as unknown as {
    state?: { sessionStatus: MoneyHomeKycSession };
  };
  restoreMoneyHomeKycState?.();
  const previousKycState = kycController.state;
  kycController.state = { sessionStatus };
  restoreMoneyHomeKycState = (): void => {
    if (previousKycState === undefined) {
      delete kycController.state;
      return;
    }
    kycController.state = previousKycState;
  };
  if (options.fundedMoneyAccount) {
    mockMoneyHomeBalance();
  }

  const view = renderScreenWithRoutes(
    MoneyHomeView,
    { name: Routes.MONEY.HOME },
    [
      {
        name: Routes.RAMP.VBA_ONBOARDING,
        Component: VbaOnboardingNavigator,
      },
    ],
    { state },
  );
  bindMoneyHomeStore(view.store);

  return view;
}

/** Money home with 2-step verification available and the Money modal stack registered. */
export function renderMoneyHomeMfa(): ReturnType<
  typeof renderScreenWithRoutes
> {
  const state = buildMoneyHomeState(
    {},
    {
      [IS_MONEY_MFA_ENABLED_FLAG_NAME]: ENABLED_FLAG,
      [FeatureFlagNames.mfaUiKit]: ENABLED_FLAG,
    },
  );
  mockMoneyHomeBalance();

  const view = renderScreenWithRoutes(
    MoneyHomeView,
    { name: Routes.MONEY.HOME },
    [
      { name: Routes.MONEY.MFA_INTRO },
      { name: Routes.MONEY.MODALS.ROOT, Component: MoneyModalStack },
    ],
    { state },
  );
  bindMoneyHomeStore(view.store);
  return view;
}

interface RenderMoneyHomeWithEarningsOptions {
  earningsHistoryEnabled?: boolean;
}

/**
 * Funded Money Home with the full Earnings destination registered.
 *
 * Call `setupMoneyEarningsApiMock` before rendering so the wrapped messenger
 * implementation can serve positions and historical earnings.
 */
export function renderMoneyHomeWithEarnings({
  earningsHistoryEnabled = true,
}: RenderMoneyHomeWithEarningsOptions = {}): ReturnType<
  typeof renderScreenWithRoutes
> {
  const state = initialStateMoney({
    remoteFeatureFlags: {
      moneyEnableMoneyAccount: ENABLED_FLAG,
      earnMoneyEarningSectionEnabled: ENABLED_FLAG,
      earnMoneyEarningHistoryEnabled: earningsHistoryEnabled
        ? ENABLED_FLAG
        : { enabled: false, minimumVersion: '0.0.0' },
      earnMoneyCardTiltAnimationEnabled: {
        enabled: false,
        minimumVersion: '0.0.0',
      },
      earnMoneyCardFlipAnimationEnabled: {
        enabled: false,
        minimumVersion: '0.0.0',
      },
    },
  })
    .withOverrides({
      engine: {
        backgroundState: {
          GeolocationController: { location: 'US' },
          AccountTreeController: {
            accountTree: {
              wallets: {
                'wallet-1': {
                  groups: {
                    'group-1': {
                      accounts: ['money-account-1'],
                    },
                  },
                },
              },
            },
            selectedAccountGroup: 'group-1',
          },
          PreferencesController: {
            tokenSortConfig: {
              key: 'tokenFiatAmount',
              order: 'dsc',
              sortCallback: 'stringNumeric',
            },
          },
        },
      },
    } as unknown as DeepPartial<RootState>)
    .build();

  mockMoneyHomeBalance();

  const queryClient = createComponentViewQueryClient();
  queryClient.setQueryData(
    getMoneyAccountBalanceQueryKey(MONEY_ACCOUNT_ADDRESS),
    MONEY_HOME_BALANCE,
  );
  const view = renderScreenWithRoutes(
    MoneyHomeView,
    { name: Routes.MONEY.HOME },
    [
      {
        name: Routes.MONEY.EARNINGS,
        Component: MoneyEarningsView,
      },
    ],
    { state },
    undefined,
    queryClient,
  );
  bindMoneyHomeStore(view.store);
  return view;
}
