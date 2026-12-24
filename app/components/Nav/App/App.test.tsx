import React from 'react';
import { DeepPartial } from '../../../util/test/renderWithProvider';
import { backgroundState } from '../../../util/test/initial-root-state';
import { initialState as initialSecurityState } from '../../../reducers/security';
import App from '.';
import { act, cleanup, render, waitFor } from '@testing-library/react-native';
import { RootState } from '../../../reducers';
import Routes from '../../../constants/navigation/Routes';
import {
  OPTIN_META_METRICS_UI_SEEN,
  EXISTING_USER,
} from '../../../constants/storage';
import {
  CommonActions,
  createNavigationContainerRef,
  NavigationContainer,
  NavigationProp,
  NavigationState,
  ParamListBase,
  StackActions,
  PartialState,
} from '@react-navigation/native';
import configureMockStore from 'redux-mock-store';
import { legacy_createStore as createStore } from 'redux';
import { Provider } from 'react-redux';
import { mockTheme, ThemeContext } from '../../../util/theme';
import { UIMessengerProvider } from '../../../contexts/ui-messenger';
import { createMockUIMessenger } from '../../../util/test/mock-ui-messenger';
import { View as MockView } from 'react-native';
import StorageWrapper from '../../../store/storage-wrapper';
import { internalAccount1 as mockAccount } from '../../../util/test/accountsControllerTestUtils';
import { KeyringTypes } from '@metamask/keyring-controller';
import { AccountDetailsIds } from '../../Views/MultichainAccounts/AccountDetails.testIds';
import { AvatarAccountType } from '../../../component-library/components/Avatars/Avatar';
import { selectSeedlessOnboardingLoginFlow } from '../../../selectors/seedlessOnboardingController';
import { TraceName } from '../../../util/trace';
import { isNetworkUiRedesignEnabled } from '../../../util/networks/isNetworkUiRedesignEnabled';
import { AddressListViewedSource } from '../../../util/analytics/addressListViewedTracking';
import Logger from '../../../util/Logger';

const mockQueueColdHomepageReadyTrace = jest.fn();
const mockDiscardColdHomepageReadyTrace = jest.fn();
jest.mock('../../../core/Performance/HomepageReady', () => ({
  queueColdHomepageReadyTrace: (...args: unknown[]) =>
    mockQueueColdHomepageReadyTrace(...args),
  discardColdHomepageReadyTrace: (...args: unknown[]) =>
    mockDiscardColdHomepageReadyTrace(...args),
}));

const initialState: DeepPartial<RootState> = {
  user: {
    userLoggedIn: true,
  },
  settings: {
    basicFunctionalityEnabled: true,
  },
  security: initialSecurityState,
  engine: {
    backgroundState,
  },
};

const MOCK_FOX_LOADER_ID = 'FOX_LOADER_ID';

jest.mock(
  '../../UI/FoxLoader',
  () =>
    function MockFoxLoader() {
      return <MockView testID={MOCK_FOX_LOADER_ID} />;
    },
);

// The mock keeps AppFlow routing tests focused on the AppFlow boundary.
jest.mock('../Main', () => () => <MockView testID="mock-main" />);

jest.mock('../../../core/NavigationService', () => ({
  navigation: {
    reset: jest.fn(),
  },
}));

jest.mock('../../hooks/useOTAUpdates', () => ({
  useOTAUpdates: jest.fn(),
}));

jest.mock('../../UI/Predict/hooks/usePredictToastRegistrations', () => ({
  usePredictToastRegistrations: jest.fn().mockReturnValue([]),
}));

jest.mock('../../UI/QuickBuy/hooks/useQuickBuyToastRegistrations', () => ({
  useQuickBuyToastRegistrations: jest.fn().mockReturnValue([]),
}));

jest.mock('../../UI/Bridge/hooks/useBridgeToastRegistrations', () => ({
  useBridgeToastRegistrations: jest.fn().mockReturnValue([]),
}));

jest.mock('../../Views/SocialLeaderboard/PostTradeShareBottomSheet', () => ({
  PostTradeShareBottomSheet: () => null,
}));

jest.mock('../../UI/Ramp/RampsBootstrap', () => () => null);
jest.mock('../../UI/Ramp/components/RampsServiceDisruptionModal', () => () => (
  <MockView testID="mock-ramps-service-disruption-modal" />
));

jest.mock('../../Views/Onboarding', () => () => (
  <MockView testID="mock-onboarding" />
));
jest.mock('../../Views/ChoosePassword', () => () => (
  <MockView testID="mock-choose-password" />
));
jest.mock('../../Views/ImportFromSecretRecoveryPhrase', () => () => (
  <MockView testID="mock-import-srp" />
));
jest.mock('../../Views/Login', () => () => <MockView testID="mock-login" />);
jest.mock('../../Views/SimpleWebview', () => () => (
  <MockView testID="mock-webview" />
));
jest.mock('../../Views/OnboardingSuccess', () => () => (
  <MockView testID="mock-onboarding-success" />
));
jest.mock('../../Views/OnboardingSuccess/DefaultSettings', () => () => (
  <MockView testID="mock-default-settings" />
));
jest.mock(
  '../../Views/OnboardingSuccess/OnboardingGeneralSettings',
  () => () => <MockView testID="mock-general-settings" />,
);
jest.mock(
  '../../Views/OnboardingSuccess/OnboardingAssetsSettings',
  () => () => <MockView testID="mock-assets-settings" />,
);
jest.mock(
  '../../Views/OnboardingSuccess/OnboardingSecuritySettings',
  () => () => <MockView testID="mock-security-settings" />,
);
jest.mock('../../Views/AccountBackupStep1', () => () => (
  <MockView testID="mock-backup-step1" />
));
jest.mock('../../Views/AccountBackupStep1B', () => () => (
  <MockView testID="mock-backup-step1b" />
));
jest.mock('../../Views/ManualBackupStep1', () => () => (
  <MockView testID="mock-manual-backup-1" />
));
jest.mock('../../Views/ManualBackupStep2', () => () => (
  <MockView testID="mock-manual-backup-2" />
));
jest.mock('../../Views/ManualBackupStep3', () => () => (
  <MockView testID="mock-manual-backup-3" />
));
jest.mock('../../Views/OAuthRehydration', () => () => (
  <MockView testID="mock-oauth" />
));
jest.mock('../../Views/QRTabSwitcher', () => () => (
  <MockView testID="mock-qr-tab" />
));
jest.mock('../../UI/OptinMetrics', () => () => (
  <MockView testID="mock-optin" />
));
jest.mock('../../Views/OnboardingInterestQuestionnaire', () => () => (
  <MockView testID="mock-onboarding-interest-questionnaire" />
));
jest.mock(
  '../../Views/OnboardingCryptoExperienceQuestionnaire/OnboardingCryptoExperienceQuestionnaire',
  () => () => (
    <MockView testID="mock-onboarding-crypto-experience-questionnaire" />
  ),
);
jest.mock('../../Views/AccountStatus', () => () => (
  <MockView testID="mock-account-status" />
));
jest.mock('../../Views/WalletCreationError', () => () => (
  <MockView testID="mock-wallet-error" />
));
jest.mock('../../Views/ImportPrivateKey', () => () => (
  <MockView testID="mock-import-pk" />
));
jest.mock('../../Views/ImportPrivateKeySuccess', () => () => (
  <MockView testID="mock-import-pk-success" />
));
jest.mock('../../Views/ImportNewSecretRecoveryPhrase', () => () => (
  <MockView testID="mock-import-new-srp" />
));
jest.mock('../../UI/SeedphraseModal', () => () => (
  <MockView testID="mock-seedphrase-modal" />
));
let mockQrNavigation: Pick<NavigationProp<ParamListBase>, 'dispatch'>;
jest.mock(
  '../../Views/ConnectQRHardware',
  () =>
    ({ navigation }: { navigation: typeof mockQrNavigation }) => {
      mockQrNavigation = navigation;
      return <MockView testID="mock-qr-hw" />;
    },
);
jest.mock('../../Views/LedgerSelectAccount', () => () => (
  <MockView testID="mock-ledger-select" />
));
jest.mock('../../Views/ConnectHardware/SelectHardware', () => () => (
  <MockView testID="mock-select-hw" />
));
jest.mock('../../Views/AddWallet', () => () => (
  <MockView testID="mock-add-wallet" />
));
jest.mock('../../Views/AddDeviceToWallet', () => () => (
  <MockView testID="mock-add-device-to-wallet" />
));
jest.mock(
  '../../Views/AddDeviceToWallet/VerificationCodeBottomSheet',
  () => () => <MockView testID="mock-add-device-verification" />,
);
jest.mock('../../Views/WalletActions', () => () => (
  <MockView testID="mock-wallet-actions" />
));
jest.mock('../../Views/TradeWalletActions', () => () => (
  <MockView testID="mock-trade-actions" />
));
jest.mock('../../UI/FundActionMenu', () => () => (
  <MockView testID="mock-fund-menu" />
));
jest.mock('../../UI/TokenDetails/components/MoreTokenActionsMenu', () => () => (
  <MockView testID="mock-more-actions" />
));
jest.mock(
  '../../UI/TokenDetails/components/SecurityBadgeBottomSheet',
  () => () => <MockView testID="mock-security-badge" />,
);
jest.mock('../../UI/DeleteWalletModal', () => () => (
  <MockView testID="mock-delete-wallet" />
));
jest.mock('../../Views/AccountActions', () => () => (
  <MockView testID="mock-account-actions" />
));
jest.mock('../../Views/EditAccountName/EditAccountName', () => () => (
  <MockView testID="mock-edit-name" />
));
jest.mock('../../UI/LedgerModals/LedgerMessageSignModal', () => () => (
  <MockView testID="mock-ledger-msg" />
));
jest.mock('../../UI/LedgerModals/LedgerTransactionModal', () => () => (
  <MockView testID="mock-ledger-tx" />
));
jest.mock('../../UI/QRHardware/QRSigningTransactionModal', () => () => (
  <MockView testID="mock-qr-sign" />
));
jest.mock('../../Views/confirmations/components/confirm', () => ({
  Confirm: () => <MockView testID="mock-confirm" />,
}));
jest.mock(
  '../../Views/confirmations/components/modals/switch-account-type-modal',
  () => () => <MockView testID="mock-switch-account" />,
);
jest.mock(
  '../../Views/confirmations/components/modals/pay-with-modal/pay-with-modal',
  () => ({ PayWithModal: () => <MockView testID="mock-pay-with" /> }),
);
jest.mock('../../UI/SelectOptionSheet/OptionsSheet', () => () => (
  <MockView testID="mock-options" />
));
jest.mock('../../Views/NetworksManagement/NetworkDetailsView', () => () => (
  <MockView testID="mock-network-details" />
));
jest.mock('../../Views/ProHub', () => () => <MockView testID="mock-pro-hub" />);
jest.mock('../../UI/Money/routes', () => ({
  ...jest.requireActual('../../UI/Money/routes'),
  MoneyModalGateway: () => <MockView testID="mock-money-modal-gateway" />,
}));
jest.mock('../../Views/ProHub/screens/Membership', () => () => (
  <MockView testID="mock-pro-hub-membership" />
));
jest.mock('../../Views/ProHub/screens/Earned', () => () => (
  <MockView testID="mock-pro-hub-earned" />
));
jest.mock('../../Views/ProHub/screens/ProHubDetail', () => ({
  MembershipValue: () => <MockView testID="mock-pro-hub-membership-value" />,
  MoneyEarnings: () => <MockView testID="mock-pro-hub-money-earnings" />,
  CardEarnings: () => <MockView testID="mock-pro-hub-card-earnings" />,
  SwapsEarnings: () => <MockView testID="mock-pro-hub-swaps-earnings" />,
  PredictEarnings: () => <MockView testID="mock-pro-hub-predict-earnings" />,
  PerpsEarnings: () => <MockView testID="mock-pro-hub-perps-earnings" />,
  PrioritySupport: () => <MockView testID="mock-pro-hub-priority-support" />,
  TransactionProtection: () => (
    <MockView testID="mock-pro-hub-transaction-protection" />
  ),
}));
jest.mock('../../Views/ProHub/screens/CancelMembership', () => () => (
  <MockView testID="mock-pro-hub-cancel-membership" />
));
jest.mock('../../Views/MultichainAccounts/AddressList', () => ({
  AddressList: () => <MockView testID="mock-address-list" />,
}));
jest.mock('../../Views/MultichainAccounts/PrivateKeyList', () => ({
  PrivateKeyList: () => <MockView testID="mock-pk-list" />,
}));
jest.mock(
  '../../Views/MultichainAccounts/sheets/MultichainAccountActions/MultichainAccountActions',
  () => () => <MockView testID="mock-mc-actions" />,
);
jest.mock('../../Views/ReturnToAppNotification', () => () => (
  <MockView testID="mock-return-notif" />
));

jest.mock('expo-sensors', () => ({
  Accelerometer: {
    setUpdateInterval: jest.fn(),
    addListener: jest.fn(),
    removeAllListeners: jest.fn(),
  },
}));

// Mock the navigation hook
const mockNavigate = jest.fn();
const mockReset = jest.fn();
const mockRoutes = [
  {
    name: 'OnboardingRootNav',
    state: {
      index: 0,
      routes: [
        {
          name: 'OnboardingNav',
          state: {
            index: 0,
            routes: [
              {
                name: 'Onboarding',
                params: {},
              },
            ],
          },
        },
      ],
    },
  },
];

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    reset: mockReset,
  }),
  useNavigationState: (
    selector: (state: { routes: typeof mockRoutes }) => unknown,
  ) => selector({ routes: mockRoutes }),
}));

// Mock Logger
jest.mock('../../../util/Logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
}));

const mockTrace = jest.fn();
const mockEndTrace = jest.fn();
jest.mock('../../../util/trace', () => ({
  ...jest.requireActual('../../../util/trace'),
  trace: (...args: unknown[]) => mockTrace(...args),
  endTrace: (...args: unknown[]) => mockEndTrace(...args),
}));

const mockMarkStartup = jest.fn();
jest.mock('../../../core/Performance/startupStageSpans', () => ({
  ...jest.requireActual('../../../core/Performance/startupStageSpans'),
  markStartup: (...args: unknown[]) => mockMarkStartup(...args),
}));

const mockCheckIsSeedlessPasswordOutdated = jest
  .fn()
  .mockResolvedValue(undefined);
jest.mock('../../../core', () => ({
  Authentication: {
    checkIsSeedlessPasswordOutdated: (...args: unknown[]) =>
      mockCheckIsSeedlessPasswordOutdated(...args),
  },
}));

jest.mock('../../../selectors/seedlessOnboardingController', () => ({
  selectSeedlessOnboardingLoginFlow: jest.fn(),
}));

jest.mock('../../../util/networks/isNetworkUiRedesignEnabled', () => ({
  isNetworkUiRedesignEnabled: jest.fn().mockReturnValue(true),
}));

// Mock AppStateEventProcessor
jest.mock('../../../core/AppStateEventListener', () => ({
  AppStateEventProcessor: {
    setCurrentDeeplink: jest.fn(),
  },
}));

// Mock checkForDeeplink action
jest.mock('../../../actions/user', () => ({
  checkForDeeplink: jest.fn(() => ({ type: 'CHECK_FOR_DEEPLINK' })),
}));

// Need to mock this module since it uses store.getState, which interferes with the mocks from this test file.
jest.mock(
  '../../../util/metrics/UserSettingsAnalyticsMetaData/generateUserProfileAnalyticsMetaData',
  () => jest.fn().mockReturnValue({ userProp: 'User value' }),
);

jest.mock(
  '../../../util/metrics/DeviceAnalyticsMetaData/generateDeviceAnalyticsMetaData',
  () => jest.fn().mockReturnValue({ deviceProp: 'Device value' }),
);

// Mock essential dependencies
jest.mock('react-native-branch', () => ({
  subscribe: jest.fn(),
  getLatestReferringParams: jest.fn().mockResolvedValue({}),
}));

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('1.0.0'),
  getBuildNumber: jest.fn().mockReturnValue('100'),
  getBundleId: jest.fn().mockReturnValue('io.metamask'),
}));

jest.mock('../../../selectors/accountsController', () => ({
  ...jest.requireActual('../../../selectors/accountsController'),
  getMemoizedInternalAccountByAddress: jest.fn(() => mockAccount),
}));

jest.mock('../../../selectors/networkController', () => ({
  ...jest.requireActual('../../../selectors/networkController'),
  selectChainId: jest.fn().mockReturnValue('1'),
}));

jest.mock('../../../util/address', () => ({
  ...jest.requireActual('../../../util/address'),
  getInternalAccountByAddress: () => mockAccount,
  getAddressAccountType: jest.fn().mockReturnValue('MetaMask'),
}));

jest.mock('../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: jest.fn(() => ({
    trackEvent: jest.fn(),
    createEventBuilder: jest.requireActual(
      '../../../util/analytics/AnalyticsEventBuilder',
    ).AnalyticsEventBuilder.createEventBuilder,
  })),
}));

jest.mock('../../hooks/useAsyncResult', () => ({
  useAsyncResultOrThrow: jest.fn().mockResolvedValue({
    pending: false,
    value: {},
  }),
}));

// Mock 7702 networks
jest.mock('../../Views/confirmations/hooks/7702/useEIP7702Networks', () => ({
  useEIP7702Networks: jest.fn().mockReturnValue({
    network7702List: [],
    networkSupporting7702Present: false,
    pending: false,
  }),
}));

jest.mock('../../../core/Multichain/networks', () => ({
  getMultichainBlockExplorer: jest.fn().mockReturnValue({
    url: 'https://etherscan.io/address/0x1232323',
    title: 'Etherscan (Multichain)',
    blockExplorerName: 'Etherscan (Multichain)',
  }),
}));

describe('App', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigate.mockClear();
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  describe('Renders multichain account details', () => {
    const mockAccountGroupId = 'keyring:test-hd/ethereum' as const;
    const mockAccountGroup = {
      id: mockAccountGroupId,
      accounts: [mockAccount.id],
      metadata: {
        name: 'Account Group',
      },
    };

    const mockLoggedInState = {
      ...initialState,
      user: {
        userLoggedIn: true,
      },
      settings: {
        avatarAccountType: AvatarAccountType.Maskicon,
      },
      engine: {
        ...initialState.engine,
        backgroundState: {
          ...initialState.engine?.backgroundState,
          KeyringController: {
            isUnlocked: true,
            keyrings: [
              {
                type: KeyringTypes.hd,
                metadata: {
                  name: 'Test Keyring',
                  id: 'test-hd',
                },
                accounts: [mockAccount.address],
              },
            ],
          },
          AccountTreeController: {
            accountTree: {
              wallets: {
                'test-hd': {
                  id: 'test-hd',
                  metadata: {
                    name: 'Test Keyring',
                  },
                  groups: {
                    [mockAccountGroupId]: mockAccountGroup,
                  },
                },
              },
            },
          },
        },
      },
    };

    beforeEach(() => {
      // Mock the storage item to simulate existing user and bypass onboarding
      jest.spyOn(StorageWrapper, 'getItem').mockImplementation(async (key) => {
        if (key === EXISTING_USER) {
          return true; // User exists
        }
        if (key === OPTIN_META_METRICS_UI_SEEN) {
          return true; // OptinMetrics UI has been seen
        }

        return null; // Default for other keys
      });

      jest.mock('../../../core/Engine', () => ({
        context: {
          TransactionController: {
            isAtomicBatchSupported: () => true,
          },
        },
      }));
    });

    const renderAppWithRouteState = (
      routeState: PartialState<NavigationState>,
    ) => {
      const mockStore = configureMockStore();
      const store = mockStore(mockLoggedInState);
      const navigationRef = createNavigationContainerRef();

      const Providers = ({ children }: { children: React.ReactElement }) => (
        <NavigationContainer initialState={routeState} ref={navigationRef}>
          <Provider store={store}>
            <ThemeContext.Provider value={mockTheme}>
              {children}
            </ThemeContext.Provider>
          </Provider>
        </NavigationContainer>
      );

      return { ...render(<App />, { wrapper: Providers }), navigationRef };
    };

    describe.each([
      { parent: 'AppFlow', fromGroupDetails: false },
      { parent: 'MultichainAccountGroupDetails', fromGroupDetails: true },
    ])('$parent list screens', ({ fromGroupDetails }) => {
      const renderListCaller = () =>
        renderAppWithRouteState({
          routes: [
            fromGroupDetails
              ? {
                  name: Routes.MULTICHAIN_ACCOUNTS.ACCOUNT_GROUP_DETAILS,
                  params: { accountGroup: mockAccountGroup },
                }
              : { name: Routes.FOX_LOADER },
          ],
        });

      describe.each([
        {
          name: Routes.MULTICHAIN_ACCOUNTS.ADDRESS_LIST,
          testID: 'mock-address-list',
          params: {
            groupId: mockAccountGroupId,
            title: 'Addresses',
            source: AddressListViewedSource.ACCOUNT_DETAILS,
            onLoad: jest.fn(),
          },
        },
        {
          name: Routes.MULTICHAIN_ACCOUNTS.PRIVATE_KEY_LIST,
          testID: 'mock-pk-list',
          params: { groupId: mockAccountGroupId, title: 'Private keys' },
        },
      ])('$name', ({ name, testID, params }) => {
        it('mounts directly with the supplied params', async () => {
          const { getByTestId, navigationRef } = renderListCaller();

          await act(async () => {
            navigationRef.dispatch(CommonActions.navigate(name, params));
          });

          expect(getByTestId(testID)).toBeOnTheScreen();
          const root = navigationRef.getRootState();
          const rootRoute = root.routes[root.index];
          const owner = fromGroupDetails ? rootRoute.state : root;
          if (fromGroupDetails) {
            expect(rootRoute.name).toBe(
              Routes.MULTICHAIN_ACCOUNTS.ACCOUNT_GROUP_DETAILS,
            );
          }
          const route = owner?.routes[owner.index ?? 0];
          expect(route).toMatchObject({ name, params });
          expect(route?.state).toBeUndefined();
          expect(navigationRef.getCurrentRoute()?.key).toBe(route?.key);
        });

        it('returns to its caller on Back', async () => {
          const { navigationRef } = renderListCaller();
          const callerKey = navigationRef.getCurrentRoute()?.key;
          expect(callerKey).toBeDefined();
          await act(async () => {
            navigationRef.dispatch(CommonActions.navigate(name, params));
          });
          expect(navigationRef.getCurrentRoute()?.name).toBe(name);

          await act(async () => {
            navigationRef.goBack();
          });

          expect(navigationRef.getCurrentRoute()?.key).toBe(callerKey);
        });
      });
    });

    it('renders the multichain account details screen when navigated to', async () => {
      const routeState = {
        index: 0,
        routes: [
          {
            name: Routes.MULTICHAIN_ACCOUNTS.ACCOUNT_DETAILS,
            params: {
              account: mockAccount,
            },
          },
        ],
      };

      const { getByTestId } = renderAppWithRouteState(routeState);

      await waitFor(() => {
        expect(
          getByTestId(AccountDetailsIds.ACCOUNT_DETAILS_CONTAINER),
        ).toBeOnTheScreen();
      });
    });

    it('renders the multichain account edit name screen when navigated to', async () => {
      const routeState = {
        index: 0,
        routes: [
          {
            name: Routes.MULTICHAIN_ACCOUNTS.ACCOUNT_GROUP_DETAILS,
            params: {
              screen: Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.EDIT_ACCOUNT_NAME,
              params: {
                accountGroup: mockAccountGroup,
              },
            },
          },
        ],
      };

      const { getByText } = renderAppWithRouteState(routeState);

      await waitFor(() => {
        expect(getByText('Account Group')).toBeOnTheScreen();
        expect(getByText('Account name')).toBeOnTheScreen();
      });
    });

    it('renders the multichain account share address screen when navigated to', async () => {
      const routeState = {
        index: 0,
        routes: [
          {
            name: Routes.MODAL.MULTICHAIN_ACCOUNT_DETAIL_ACTIONS,
            params: {
              screen: Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.SHARE_ADDRESS,
              params: {
                account: mockAccount,
              },
            },
          },
        ],
      };

      const { getByText } = renderAppWithRouteState(routeState);

      await waitFor(() => {
        expect(getByText('Share address')).toBeOnTheScreen();
      });
    });
  });

  describe('route registration', () => {
    const renderAppWithRouteState = (
      routeState: PartialState<NavigationState>,
    ) => {
      const mockStore = configureMockStore();
      const store = mockStore(initialState);

      const Providers = ({ children }: { children: React.ReactElement }) => (
        <NavigationContainer initialState={routeState}>
          <Provider store={store}>
            <ThemeContext.Provider value={mockTheme}>
              {children}
            </ThemeContext.Provider>
          </Provider>
        </NavigationContainer>
      );

      return render(<App />, { wrapper: Providers });
    };

    it('registers the eligibility failed modal route', async () => {
      const routeState = {
        index: 0,
        routes: [
          {
            name: Routes.MODAL.ROOT_MODAL_FLOW,
            params: {
              screen: Routes.SHEET.ELIGIBILITY_FAILED_MODAL,
            },
          },
        ],
      };

      const { getByTestId } = renderAppWithRouteState(routeState);

      await waitFor(() => {
        expect(getByTestId('eligibility-failed-modal')).toBeOnTheScreen();
      });
    });

    it('registers the ramp unsupported modal route', async () => {
      const routeState = {
        index: 0,
        routes: [
          {
            name: Routes.MODAL.ROOT_MODAL_FLOW,
            params: {
              screen: Routes.SHEET.UNSUPPORTED_REGION_MODAL,
            },
          },
        ],
      };

      const { getByTestId } = renderAppWithRouteState(routeState);

      await waitFor(() => {
        expect(getByTestId('ramp-unsupported-modal')).toBeOnTheScreen();
      });
    });

    it('has wallet action modal routes defined', () => {
      expect(Routes.MODAL.WALLET_ACTIONS).toBeDefined();
      expect(Routes.MODAL.TRADE_WALLET_ACTIONS).toBeDefined();
      expect(Routes.MODAL.DELETE_WALLET).toBeDefined();
    });

    it('has sheet routes defined', () => {
      expect(Routes.SHEET.NETWORK_SELECTOR).toBeDefined();
      expect(Routes.SHEET.ONBOARDING_SHEET).toBeDefined();
      expect(Routes.SHEET.SDK_LOADING).toBeDefined();
    });

    it('has fund action menu route defined', () => {
      expect(Routes.MODAL.FUND_ACTION_MENU).toBeDefined();
    });

    it('has more token actions menu route defined', () => {
      expect(Routes.MODAL.MORE_TOKEN_ACTIONS_MENU).toBeDefined();
    });

    it('has modal confirmation routes defined', () => {
      expect(Routes.MODAL.MODAL_CONFIRMATION).toBeDefined();
      expect(Routes.MODAL.MODAL_MANDATORY).toBeDefined();
    });

    it('has sdk related routes defined', () => {
      expect(Routes.SHEET.SDK_FEEDBACK).toBeDefined();
      expect(Routes.SHEET.SDK_MANAGE_CONNECTIONS).toBeDefined();
      expect(Routes.SHEET.SDK_DISCONNECT).toBeDefined();
    });
  });

  describe('app route constants', () => {
    it('has onboarding flow routes defined', () => {
      expect(Routes.ONBOARDING.NAV).toBeDefined();
      expect(Routes.ONBOARDING.HOME_NAV).toBeDefined();
      expect(Routes.ONBOARDING.LOGIN).toBeDefined();
    });

    it('preserves the public hardware wallet route names', () => {
      expect(Routes.HW.CONNECT).toBe('ConnectHardwareWalletFlow');
      expect(Routes.HW.CONNECT_QR_DEVICE).toBe('ConnectQRHardwareFlow');
      expect(Routes.HW.CONNECT_LEDGER).toBe('ConnectLedgerFlow');
    });

    it('has vault recovery routes defined', () => {
      expect(Routes.VAULT_RECOVERY.RESTORE_WALLET).toBeDefined();
      expect(Routes.VAULT_RECOVERY.WALLET_RESTORED).toBeDefined();
      expect(Routes.VAULT_RECOVERY.WALLET_RESET_NEEDED).toBeDefined();
    });

    it('has network routes defined', () => {
      expect(Routes.ADD_NETWORK).toBeDefined();
      expect(Routes.EDIT_NETWORK).toBeDefined();
    });

    it('has confirmation routes defined', () => {
      expect(Routes.CONFIRMATION_REQUEST_MODAL).toBeDefined();
      expect(Routes.CONFIRMATION_SWITCH_ACCOUNT_TYPE).toBeDefined();
      expect(Routes.CONFIRMATION_PAY_WITH_MODAL).toBeDefined();
    });

    it('has multichain account routes defined', () => {
      expect(Routes.MULTICHAIN_ACCOUNTS.ACCOUNT_DETAILS).toBeDefined();
      expect(Routes.MULTICHAIN_ACCOUNTS.ACCOUNT_GROUP_DETAILS).toBeDefined();
      expect(Routes.MULTICHAIN_ACCOUNTS.ADDRESS_LIST).toBeDefined();
      expect(Routes.MULTICHAIN_ACCOUNTS.PRIVATE_KEY_LIST).toBeDefined();
    });

    it('has ledger transaction modal routes defined', () => {
      expect(Routes.LEDGER_TRANSACTION_MODAL).toBeDefined();
      expect(Routes.LEDGER_MESSAGE_SIGN_MODAL).toBeDefined();
    });

    it('has QR signing routes defined', () => {
      expect(Routes.QR_SIGNING_TRANSACTION_MODAL).toBeDefined();
      expect(Routes.QR_TAB_SWITCHER).toBeDefined();
    });

    it('has edit account name route defined', () => {
      expect(Routes.EDIT_ACCOUNT_NAME).toBeDefined();
    });

    it('has multi SRP routes defined', () => {
      expect(Routes.MULTI_SRP.IMPORT).toBeDefined();
    });

    it('has options sheet route defined', () => {
      expect(Routes.OPTIONS_SHEET).toBeDefined();
    });

    it('has fox loader route defined', () => {
      expect(Routes.FOX_LOADER).toBeDefined();
    });

    it('has webview routes defined', () => {
      expect(Routes.WEBVIEW.SIMPLE).toBeDefined();
      expect(Routes.WEBVIEW.MAIN).toBeDefined();
    });
  });

  describe('AppFlow navigation structure', () => {
    const renderAppWithDefaultState = (
      routeState: PartialState<NavigationState>,
    ) => {
      const mockStore = configureMockStore();
      const store = mockStore(initialState);

      const Providers = ({ children }: { children: React.ReactElement }) => (
        <NavigationContainer initialState={routeState}>
          <Provider store={store}>
            <ThemeContext.Provider value={mockTheme}>
              {children}
            </ThemeContext.Provider>
          </Provider>
        </NavigationContainer>
      );

      return render(<App />, { wrapper: Providers });
    };

    it('renders the fox loader as initial route', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.FOX_LOADER }],
      };

      const { getByTestId } = renderAppWithDefaultState(routeState);

      await waitFor(() => {
        expect(getByTestId(MOCK_FOX_LOADER_ID)).toBeTruthy();
      });
    });
  });

  describe('Onboarding navigation', () => {
    it('has onboarding success flow route defined', () => {
      expect(Routes.ONBOARDING.SUCCESS_FLOW).toBeDefined();
    });

    it('has onboarding success route defined', () => {
      expect(Routes.ONBOARDING.SUCCESS).toBeDefined();
    });

    it('has onboarding default settings route defined', () => {
      expect(Routes.ONBOARDING.DEFAULT_SETTINGS).toBeDefined();
    });

    it('has onboarding general settings route defined', () => {
      expect(Routes.ONBOARDING.GENERAL_SETTINGS).toBeDefined();
    });

    it('has onboarding assets settings route defined', () => {
      expect(Routes.ONBOARDING.ASSETS_SETTINGS).toBeDefined();
    });

    it('has onboarding security settings route defined', () => {
      expect(Routes.ONBOARDING.SECURITY_SETTINGS).toBeDefined();
    });

    it('has onboarding import from secret recovery phrase route defined', () => {
      expect(
        Routes.ONBOARDING.IMPORT_FROM_SECRET_RECOVERY_PHRASE,
      ).toBeDefined();
    });

    it('has social login routes defined', () => {
      expect(Routes.ONBOARDING.ONBOARDING_OAUTH_REHYDRATE).toBeDefined();
    });

    it('has wallet creation error route defined', () => {
      expect(Routes.ONBOARDING.WALLET_CREATION_ERROR).toBeDefined();
    });
  });

  describe('Detected tokens flow', () => {
    it('has detected tokens routes defined', () => {
      expect(Routes.SHEET.BASIC_FUNCTIONALITY).toBeDefined();
      expect(Routes.SHEET.CONFIRM_TURN_ON_BACKUP_AND_SYNC).toBeDefined();
    });
  });

  describe('Multichain account details actions', () => {
    it('has multichain account details action routes defined', () => {
      expect(
        Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.ACCOUNT_ACTIONS,
      ).toBeDefined();
      expect(
        Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.LEGACY_EDIT_ACCOUNT_NAME,
      ).toBeDefined();
      expect(
        Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.SHARE_ADDRESS,
      ).toBeDefined();
      expect(
        Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.SHARE_ADDRESS_QR,
      ).toBeDefined();
      expect(
        Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.DELETE_ACCOUNT,
      ).toBeDefined();
      expect(
        Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.SRP_REVEAL_QUIZ,
      ).toBeDefined();
      expect(
        Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.REVEAL_PRIVATE_CREDENTIAL,
      ).toBeDefined();
      expect(
        Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.REVEAL_SRP_CREDENTIAL,
      ).toBeDefined();
    });
  });

  describe('Root modal flow screens', () => {
    it('has seedphrase modal route defined', () => {
      expect(Routes.SHEET.SEEDPHRASE_MODAL).toBeDefined();
    });

    it('has skip account security modal route defined', () => {
      expect(Routes.SHEET.SKIP_ACCOUNT_SECURITY_MODAL).toBeDefined();
    });

    it('has success error sheet route defined', () => {
      expect(Routes.SHEET.SUCCESS_ERROR_SHEET).toBeDefined();
    });

    it('has experience enhancer route defined', () => {
      expect(Routes.SHEET.EXPERIENCE_ENHANCER).toBeDefined();
    });

    it('has data collection route defined', () => {
      expect(Routes.SHEET.DATA_COLLECTION).toBeDefined();
    });

    it('has account connect route defined', () => {
      expect(Routes.SHEET.ACCOUNT_CONNECT).toBeDefined();
    });

    it('has account permissions route defined', () => {
      expect(Routes.SHEET.ACCOUNT_PERMISSIONS).toBeDefined();
    });

    it('has revoke all account permissions route defined', () => {
      expect(Routes.SHEET.REVOKE_ALL_ACCOUNT_PERMISSIONS).toBeDefined();
    });

    it('has connection details route defined', () => {
      expect(Routes.SHEET.CONNECTION_DETAILS).toBeDefined();
    });

    it('has permitted networks info sheet route defined', () => {
      expect(Routes.SHEET.PERMITTED_NETWORKS_INFO_SHEET).toBeDefined();
    });

    it('has token sort route defined', () => {
      expect(Routes.SHEET.TOKEN_SORT).toBeDefined();
    });

    it('has network manager route defined', () => {
      expect(Routes.SHEET.NETWORK_MANAGER).toBeDefined();
    });

    it('has ambiguous address route defined', () => {
      expect(Routes.SHEET.AMBIGUOUS_ADDRESS).toBeDefined();
    });

    it('has turn off remember me route defined', () => {
      expect(Routes.MODAL.TURN_OFF_REMEMBER_ME).toBeDefined();
    });

    it('has srp reveal quiz route defined', () => {
      expect(Routes.MODAL.SRP_REVEAL_QUIZ).toBeDefined();
    });

    it('has account actions route defined', () => {
      expect(Routes.SHEET.ACCOUNT_ACTIONS).toBeDefined();
    });

    it('has fiat on testnets friction route defined', () => {
      expect(Routes.SHEET.FIAT_ON_TESTNETS_FRICTION).toBeDefined();
    });

    it('has show ipfs route defined', () => {
      expect(Routes.SHEET.SHOW_IPFS).toBeDefined();
    });

    it('has show nft display media route defined', () => {
      expect(Routes.SHEET.SHOW_NFT_DISPLAY_MEDIA).toBeDefined();
    });

    it('has nft auto detection modal route defined', () => {
      expect(Routes.MODAL.NFT_AUTO_DETECTION_MODAL).toBeDefined();
    });

    it('has multi rpc migration modal route defined', () => {
      expect(Routes.MODAL.MULTI_RPC_MIGRATION_MODAL).toBeDefined();
    });

    it('has show token id route defined', () => {
      expect(Routes.SHEET.SHOW_TOKEN_ID).toBeDefined();
    });

    it('has origin spam modal route defined', () => {
      expect(Routes.SHEET.ORIGIN_SPAM_MODAL).toBeDefined();
    });

    it('has change in simulation modal route defined', () => {
      expect(Routes.SHEET.CHANGE_IN_SIMULATION_MODAL).toBeDefined();
    });

    it('has tooltip modal route defined', () => {
      expect(Routes.SHEET.TOOLTIP_MODAL).toBeDefined();
    });

    it('has deep link modal route defined', () => {
      expect(Routes.MODAL.DEEP_LINK_MODAL).toBeDefined();
    });

    it('has multichain accounts intro route defined', () => {
      expect(Routes.MODAL.MULTICHAIN_ACCOUNTS_INTRO).toBeDefined();
    });

    it('has multichain accounts learn more route defined', () => {
      expect(Routes.MODAL.MULTICHAIN_ACCOUNTS_LEARN_MORE).toBeDefined();
    });

    it('has pna25 notice bottom sheet route defined', () => {
      expect(Routes.MODAL.PNA25_NOTICE_BOTTOM_SHEET).toBeDefined();
    });

    it('has sdk return to dapp notification route defined', () => {
      expect(Routes.SDK.RETURN_TO_DAPP_NOTIFICATION).toBeDefined();
    });

    it('has multichain transaction details route defined', () => {
      expect(Routes.SHEET.MULTICHAIN_TRANSACTION_DETAILS).toBeDefined();
    });

    it('has import wallet tip route defined', () => {
      expect(Routes.SHEET.IMPORT_WALLET_TIP).toBeDefined();
    });

    it('has select srp route defined', () => {
      expect(Routes.SHEET.SELECT_SRP).toBeDefined();
    });
  });

  describe('Flow navigators', () => {
    it('has onboarding success flow screens defined', () => {
      expect(Routes.ONBOARDING.SUCCESS).toBeDefined();
      expect(Routes.ONBOARDING.DEFAULT_SETTINGS).toBeDefined();
      expect(Routes.ONBOARDING.GENERAL_SETTINGS).toBeDefined();
      expect(Routes.ONBOARDING.ASSETS_SETTINGS).toBeDefined();
      expect(Routes.ONBOARDING.SECURITY_SETTINGS).toBeDefined();
    });

    it('has vault recovery flow screens defined', () => {
      expect(Routes.VAULT_RECOVERY.RESTORE_WALLET).toBeDefined();
      expect(Routes.VAULT_RECOVERY.WALLET_RESTORED).toBeDefined();
      expect(Routes.VAULT_RECOVERY.WALLET_RESET_NEEDED).toBeDefined();
    });

    it('has detected tokens flow screens defined', () => {
      expect(Routes.SHEET.BASIC_FUNCTIONALITY).toBeDefined();
    });

    it('has multichain account group details screens defined', () => {
      expect(Routes.MULTICHAIN_ACCOUNTS.ACCOUNT_GROUP_DETAILS).toBeDefined();
      expect(Routes.MULTICHAIN_ACCOUNTS.WALLET_DETAILS).toBeDefined();
    });

    it('has multichain account details action screens defined', () => {
      expect(
        Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.ACCOUNT_ACTIONS,
      ).toBeDefined();
      expect(
        Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.LEGACY_EDIT_ACCOUNT_NAME,
      ).toBeDefined();
      expect(
        Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.SHARE_ADDRESS,
      ).toBeDefined();
      expect(
        Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.DELETE_ACCOUNT,
      ).toBeDefined();
    });
  });

  describe('Import flows', () => {
    it('has import private key routes defined', () => {
      expect(Routes.QR_TAB_SWITCHER).toBeDefined();
    });

    it('has import SRP routes defined', () => {
      expect(Routes.MULTI_SRP.IMPORT).toBeDefined();
    });
  });

  describe('Modal stacks', () => {
    it('has root modal flow route defined', () => {
      expect(Routes.MODAL.ROOT_MODAL_FLOW).toBeDefined();
    });

    it('has confirmation modal routes defined', () => {
      expect(Routes.CONFIRMATION_REQUEST_MODAL).toBeDefined();
      expect(Routes.CONFIRMATION_SWITCH_ACCOUNT_TYPE).toBeDefined();
      expect(Routes.CONFIRMATION_PAY_WITH_MODAL).toBeDefined();
    });

    it('has ledger modal routes defined', () => {
      expect(Routes.LEDGER_TRANSACTION_MODAL).toBeDefined();
      expect(Routes.LEDGER_MESSAGE_SIGN_MODAL).toBeDefined();
    });

    it('has QR signing modal route defined', () => {
      expect(Routes.QR_SIGNING_TRANSACTION_MODAL).toBeDefined();
    });
  });

  describe('Additional sheets and modals', () => {
    it('has security badge bottom sheet route defined', () => {
      expect(Routes.MODAL.SECURITY_BADGE_BOTTOM_SHEET).toBeDefined();
    });

    it('has more token actions menu route defined', () => {
      expect(Routes.MODAL.MORE_TOKEN_ACTIONS_MENU).toBeDefined();
    });

    it('has fund action menu route defined', () => {
      expect(Routes.MODAL.FUND_ACTION_MENU).toBeDefined();
    });

    it('has update needed modal route defined', () => {
      expect(Routes.MODAL.UPDATE_NEEDED).toBeDefined();
    });

    it('has OTA updates modal route defined', () => {
      expect(Routes.MODAL.OTA_UPDATES_MODAL).toBeDefined();
    });
  });

  describe('Account management screens', () => {
    it('has account selector route defined', () => {
      expect(Routes.MULTICHAIN_ACCOUNTS.ACCOUNT_SELECTOR).toBeDefined();
    });

    it('has manage accounts route defined', () => {
      expect(Routes.MANAGE_ACCOUNTS_VIEW).toBeDefined();
    });

    it('has address selector route defined', () => {
      expect(Routes.SHEET.ADDRESS_SELECTOR).toBeDefined();
    });

    it('has account actions route defined', () => {
      expect(Routes.SHEET.ACCOUNT_ACTIONS).toBeDefined();
    });

    it('has edit account name route defined', () => {
      expect(Routes.EDIT_ACCOUNT_NAME).toBeDefined();
    });

    it('has network selector route defined', () => {
      expect(Routes.SHEET.NETWORK_SELECTOR).toBeDefined();
    });

    it('has network manager route defined', () => {
      expect(Routes.SHEET.NETWORK_MANAGER).toBeDefined();
    });
  });

  describe('Permission screens', () => {
    it('has account connect route defined', () => {
      expect(Routes.SHEET.ACCOUNT_CONNECT).toBeDefined();
    });

    it('has account permissions route defined', () => {
      expect(Routes.SHEET.ACCOUNT_PERMISSIONS).toBeDefined();
    });

    it('has connection details route defined', () => {
      expect(Routes.SHEET.CONNECTION_DETAILS).toBeDefined();
    });

    it('has permitted networks info sheet route defined', () => {
      expect(Routes.SHEET.PERMITTED_NETWORKS_INFO_SHEET).toBeDefined();
    });
  });

  describe('SDK screens', () => {
    it('has SDK loading route defined', () => {
      expect(Routes.SHEET.SDK_LOADING).toBeDefined();
    });

    it('has SDK feedback route defined', () => {
      expect(Routes.SHEET.SDK_FEEDBACK).toBeDefined();
    });

    it('has SDK manage connections route defined', () => {
      expect(Routes.SHEET.SDK_MANAGE_CONNECTIONS).toBeDefined();
    });

    it('has SDK disconnect route defined', () => {
      expect(Routes.SHEET.SDK_DISCONNECT).toBeDefined();
    });

    it('has SDK return to dapp notification route defined', () => {
      expect(Routes.SDK.RETURN_TO_DAPP_NOTIFICATION).toBeDefined();
    });
  });

  describe('Settings and preference screens', () => {
    it('has basic functionality route defined', () => {
      expect(Routes.SHEET.BASIC_FUNCTIONALITY).toBeDefined();
    });

    it('has confirm turn on backup and sync route defined', () => {
      expect(Routes.SHEET.CONFIRM_TURN_ON_BACKUP_AND_SYNC).toBeDefined();
    });

    it('has experience enhancer route defined', () => {
      expect(Routes.SHEET.EXPERIENCE_ENHANCER).toBeDefined();
    });

    it('has data collection route defined', () => {
      expect(Routes.SHEET.DATA_COLLECTION).toBeDefined();
    });

    it('has fiat on testnets friction route defined', () => {
      expect(Routes.SHEET.FIAT_ON_TESTNETS_FRICTION).toBeDefined();
    });
  });

  describe('NFT and token screens', () => {
    it('has show IPFS route defined', () => {
      expect(Routes.SHEET.SHOW_IPFS).toBeDefined();
    });

    it('has show NFT display media route defined', () => {
      expect(Routes.SHEET.SHOW_NFT_DISPLAY_MEDIA).toBeDefined();
    });

    it('has NFT auto detection modal route defined', () => {
      expect(Routes.MODAL.NFT_AUTO_DETECTION_MODAL).toBeDefined();
    });

    it('has show token ID route defined', () => {
      expect(Routes.SHEET.SHOW_TOKEN_ID).toBeDefined();
    });

    it('has token sort route defined', () => {
      expect(Routes.SHEET.TOKEN_SORT).toBeDefined();
    });
  });

  describe('Security screens', () => {
    it('has SRP reveal quiz route defined', () => {
      expect(Routes.MODAL.SRP_REVEAL_QUIZ).toBeDefined();
    });

    it('has turn off remember me route defined', () => {
      expect(Routes.MODAL.TURN_OFF_REMEMBER_ME).toBeDefined();
    });

    it('has seedphrase modal route defined', () => {
      expect(Routes.SHEET.SEEDPHRASE_MODAL).toBeDefined();
    });

    it('has skip account security modal route defined', () => {
      expect(Routes.SHEET.SKIP_ACCOUNT_SECURITY_MODAL).toBeDefined();
    });

    it('has reveal private credential route defined', () => {
      expect(Routes.SETTINGS.REVEAL_PRIVATE_CREDENTIAL).toBeDefined();
    });
  });

  describe('Notification and alert screens', () => {
    it('has origin spam modal route defined', () => {
      expect(Routes.SHEET.ORIGIN_SPAM_MODAL).toBeDefined();
    });

    it('has change in simulation modal route defined', () => {
      expect(Routes.SHEET.CHANGE_IN_SIMULATION_MODAL).toBeDefined();
    });

    it('has ambiguous address route defined', () => {
      expect(Routes.SHEET.AMBIGUOUS_ADDRESS).toBeDefined();
    });

    it('has tooltip modal route defined', () => {
      expect(Routes.SHEET.TOOLTIP_MODAL).toBeDefined();
    });
  });

  describe('Multichain introduction screens', () => {
    it('has multichain accounts intro route defined', () => {
      expect(Routes.MODAL.MULTICHAIN_ACCOUNTS_INTRO).toBeDefined();
    });

    it('has multichain accounts learn more route defined', () => {
      expect(Routes.MODAL.MULTICHAIN_ACCOUNTS_LEARN_MORE).toBeDefined();
    });

    it('has PNA25 notice bottom sheet route defined', () => {
      expect(Routes.MODAL.PNA25_NOTICE_BOTTOM_SHEET).toBeDefined();
    });
  });

  describe('Transaction screens', () => {
    it('has multichain transaction details route defined', () => {
      expect(Routes.SHEET.MULTICHAIN_TRANSACTION_DETAILS).toBeDefined();
    });
  });

  describe('Ramp screens', () => {
    it('has eligibility failed modal route defined', () => {
      expect(Routes.SHEET.ELIGIBILITY_FAILED_MODAL).toBeDefined();
    });

    it('has unsupported region modal route defined', () => {
      expect(Routes.SHEET.UNSUPPORTED_REGION_MODAL).toBeDefined();
    });
  });

  describe('Wallet action screens', () => {
    it('has wallet actions route defined', () => {
      expect(Routes.MODAL.WALLET_ACTIONS).toBeDefined();
    });

    it('has trade wallet actions route defined', () => {
      expect(Routes.MODAL.TRADE_WALLET_ACTIONS).toBeDefined();
    });

    it('has delete wallet route defined', () => {
      expect(Routes.MODAL.DELETE_WALLET).toBeDefined();
    });
  });

  describe('Deep link screens', () => {
    it('has deep link modal route defined', () => {
      expect(Routes.MODAL.DEEP_LINK_MODAL).toBeDefined();
    });
  });

  describe('Options screens', () => {
    it('has options sheet route defined', () => {
      expect(Routes.OPTIONS_SHEET).toBeDefined();
    });
  });

  describe('Browser tabs', () => {
    it('has max browser tabs modal route defined', () => {
      expect(Routes.MODAL.MAX_BROWSER_TABS_MODAL).toBeDefined();
    });
  });

  describe('Network screens', () => {
    it('has add network route defined', () => {
      expect(Routes.ADD_NETWORK).toBeDefined();
    });

    it('has edit network route defined', () => {
      expect(Routes.EDIT_NETWORK).toBeDefined();
    });

    it('has multi RPC migration modal route defined', () => {
      expect(Routes.MODAL.MULTI_RPC_MIGRATION_MODAL).toBeDefined();
    });
  });

  describe('Performance tracing', () => {
    const getHomepageReadyState = (
      isUnlocked: boolean,
    ): DeepPartial<RootState> => ({
      ...initialState,
      user: {
        ...initialState.user,
        existingUser: true,
      },
      engine: {
        ...initialState.engine,
        backgroundState: {
          ...initialState.engine?.backgroundState,
          KeyringController: {
            ...backgroundState.KeyringController,
            isUnlocked,
          },
        },
      },
    });

    const renderApp = (state: DeepPartial<RootState> = initialState) => {
      const mockStore = configureMockStore();
      const store = mockStore(state);

      const Providers = ({ children }: { children: React.ReactElement }) => (
        <NavigationContainer>
          <Provider store={store}>
            <ThemeContext.Provider value={mockTheme}>
              {children}
            </ThemeContext.Provider>
          </Provider>
        </NavigationContainer>
      );

      return render(<App />, { wrapper: Providers });
    };

    it('calls endTrace with UIStartup after mount', async () => {
      renderApp();

      await waitFor(() => {
        expect(mockEndTrace).toHaveBeenCalledWith({
          name: TraceName.UIStartup,
        });
      });
    });

    it('marks the first commit for the startup recorder after mount', async () => {
      mockMarkStartup.mockClear();

      renderApp();

      await waitFor(() => {
        expect(mockMarkStartup).toHaveBeenCalledWith('appFirstCommit');
      });
    });

    it('queues Homepage Ready at app open for an unlocked existing user', () => {
      renderApp(getHomepageReadyState(true));

      expect(mockQueueColdHomepageReadyTrace).toHaveBeenCalledTimes(1);
    });

    it('does not queue Homepage Ready before credentials for a locked user', () => {
      renderApp(getHomepageReadyState(false));

      expect(mockQueueColdHomepageReadyTrace).not.toHaveBeenCalled();
    });

    it('queues Homepage Ready when the unlocked state becomes available after mount', () => {
      const lockedState = getHomepageReadyState(false);
      const unlockedState = getHomepageReadyState(true);
      const store = createStore((state: unknown | undefined, action) => {
        if (action.type === 'TEST/UNLOCKED_STATE_AVAILABLE') {
          return unlockedState;
        }
        if (action.type === 'TEST/LOCKED') {
          return lockedState;
        }
        return state ?? lockedState;
      }, lockedState as unknown);
      const Providers = ({ children }: { children: React.ReactElement }) => (
        <NavigationContainer>
          <Provider store={store}>
            <ThemeContext.Provider value={mockTheme}>
              {children}
            </ThemeContext.Provider>
          </Provider>
        </NavigationContainer>
      );

      render(<App />, { wrapper: Providers });
      expect(mockQueueColdHomepageReadyTrace).not.toHaveBeenCalled();

      act(() => {
        store.dispatch({ type: 'TEST/UNLOCKED_STATE_AVAILABLE' });
      });
      act(() => {
        store.dispatch({ type: 'TEST/LOCKED' });
      });
      act(() => {
        store.dispatch({ type: 'TEST/UNLOCKED_STATE_AVAILABLE' });
      });

      expect(mockQueueColdHomepageReadyTrace).toHaveBeenCalledTimes(1);
    });

    it('does not queue Homepage Ready when a new user completes onboarding after mount', () => {
      const newUserState: DeepPartial<RootState> = {
        ...getHomepageReadyState(false),
        user: {
          ...initialState.user,
          existingUser: false,
        },
      };
      const unlockedExistingUserState = getHomepageReadyState(true);
      const store = createStore((state: unknown | undefined, action) => {
        if (action.type === 'TEST/ONBOARDING_COMPLETE') {
          return unlockedExistingUserState;
        }
        return state ?? newUserState;
      }, newUserState as unknown);
      const Providers = ({ children }: { children: React.ReactElement }) => (
        <NavigationContainer>
          <Provider store={store}>
            <ThemeContext.Provider value={mockTheme}>
              {children}
            </ThemeContext.Provider>
          </Provider>
        </NavigationContainer>
      );

      render(<App />, { wrapper: Providers });

      act(() => {
        store.dispatch({ type: 'TEST/ONBOARDING_COMPLETE' });
      });

      expect(mockQueueColdHomepageReadyTrace).not.toHaveBeenCalled();
    });
  });

  describe('Seedless password check interval', () => {
    beforeEach(() => {
      mockCheckIsSeedlessPasswordOutdated
        .mockReset()
        .mockResolvedValue(undefined);
    });

    const renderAppWithSeedlessState = (isSeedless: boolean) => {
      (
        selectSeedlessOnboardingLoginFlow as unknown as jest.Mock
      ).mockReturnValue(isSeedless);

      const mockStore = configureMockStore();
      const state: DeepPartial<RootState> = {
        ...initialState,
        engine: {
          ...initialState.engine,
          backgroundState: {
            ...initialState.engine?.backgroundState,
          },
        },
      };
      const store = mockStore(state);

      const Providers = ({ children }: { children: React.ReactElement }) => (
        <NavigationContainer>
          <Provider store={store}>
            <ThemeContext.Provider value={mockTheme}>
              {children}
            </ThemeContext.Provider>
          </Provider>
        </NavigationContainer>
      );

      return render(<App />, { wrapper: Providers });
    };

    it('calls checkIsSeedlessPasswordOutdated when isSeedlessOnboardingLoginFlow is true', async () => {
      renderAppWithSeedlessState(true);

      await waitFor(() => {
        expect(mockCheckIsSeedlessPasswordOutdated).toHaveBeenCalledWith(
          expect.objectContaining({
            skipCache: true,
            captureSentryError: false,
          }),
        );
      });
    });

    it('does not call checkIsSeedlessPasswordOutdated when isSeedlessOnboardingLoginFlow is false', () => {
      renderAppWithSeedlessState(false);

      expect(mockCheckIsSeedlessPasswordOutdated).not.toHaveBeenCalled();
    });

    it('logs error when checkIsSeedlessPasswordOutdated rejects', async () => {
      const testError = new Error('seedless check failed');
      mockCheckIsSeedlessPasswordOutdated.mockRejectedValueOnce(testError);

      renderAppWithSeedlessState(true);

      await waitFor(() => {
        expect(Logger.error).toHaveBeenCalledWith(
          testError,
          'App: Error in checkIsSeedlessPasswordOutdated',
        );
      });
    });
  });

  describe('Rendered component structure', () => {
    const renderApp = () => {
      const mockStore = configureMockStore();
      const store = mockStore(initialState);

      const Providers = ({ children }: { children: React.ReactElement }) => (
        <NavigationContainer>
          <Provider store={store}>
            <ThemeContext.Provider value={mockTheme}>
              {children}
            </ThemeContext.Provider>
          </Provider>
        </NavigationContainer>
      );

      return render(<App />, { wrapper: Providers });
    };

    it('renders without crashing', () => {
      const { toJSON } = renderApp();
      expect(toJSON()).toBeTruthy();
    });

    it('renders the FoxLoader as default initial route', async () => {
      const { getByTestId } = renderApp();

      await waitFor(() => {
        expect(getByTestId(MOCK_FOX_LOADER_ID)).toBeTruthy();
      });
    });
  });

  describe('Sub-navigator rendering', () => {
    const renderAppAtRoute = (
      routeState: PartialState<NavigationState>,
      state: DeepPartial<RootState> = initialState,
    ) => {
      const mockStore = configureMockStore();
      const store = mockStore(state);
      const navigationRef = createNavigationContainerRef();

      const Providers = ({ children }: { children: React.ReactElement }) => (
        <NavigationContainer initialState={routeState} ref={navigationRef}>
          <Provider store={store}>
            <ThemeContext.Provider value={mockTheme}>
              {children}
            </ThemeContext.Provider>
          </Provider>
        </NavigationContainer>
      );

      return { ...render(<App />, { wrapper: Providers }), navigationRef };
    };

    it('renders OnboardingRootNav with nested OnboardingNav', async () => {
      const routeState = {
        index: 0,
        routes: [
          {
            name: 'OnboardingRootNav',
            state: {
              index: 0,
              routes: [
                {
                  name: 'OnboardingNav',
                  state: {
                    index: 0,
                    routes: [{ name: 'Onboarding' }],
                  },
                },
              ],
            },
          },
        ],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-onboarding')).toBeOnTheScreen();
      });
    });

    it('renders OnboardingInterestQuestionnaire when it is the active OnboardingNav route', async () => {
      const routeState = {
        index: 0,
        routes: [
          {
            name: 'OnboardingRootNav',
            state: {
              index: 0,
              routes: [
                {
                  name: 'OnboardingNav',
                  state: {
                    index: 0,
                    routes: [
                      {
                        name: Routes.ONBOARDING.INTEREST_QUESTIONNAIRE,
                        params: { onComplete: jest.fn() },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(
          getByTestId('mock-onboarding-interest-questionnaire'),
        ).toBeOnTheScreen();
      });
    });

    it('renders OnboardingCryptoExperienceQuestionnaire when it is the active OnboardingNav route', async () => {
      const routeState = {
        index: 0,
        routes: [
          {
            name: 'OnboardingRootNav',
            state: {
              index: 0,
              routes: [
                {
                  name: 'OnboardingNav',
                  state: {
                    index: 0,
                    routes: [
                      {
                        name: Routes.ONBOARDING.CRYPTO_EXPERIENCE_QUESTIONNAIRE,
                        params: { onComplete: jest.fn() },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(
          getByTestId('mock-onboarding-crypto-experience-questionnaire'),
        ).toBeOnTheScreen();
      });
    });

    it('renders VaultRecoveryFlow', async () => {
      const routeState = {
        index: 0,
        routes: [
          {
            name: Routes.VAULT_RECOVERY.RESTORE_WALLET,
          },
        ],
      };

      const { toJSON } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(toJSON()).toBeTruthy();
      });
    });

    it('renders ImportPrivateKeyView flow', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: 'ImportPrivateKeyView' }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-import-pk')).toBeTruthy();
      });
    });

    it('renders ImportSRPView flow', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: 'ImportSRPView' }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-import-new-srp')).toBeTruthy();
      });
    });

    it.each([
      { name: Routes.HW.CONNECT, testId: 'mock-select-hw' },
      { name: Routes.HW.CONNECT_LEDGER, testId: 'mock-ledger-select' },
      {
        name: Routes.HW.CONNECT_QR_DEVICE,
        params: { hideMarketingContent: true },
        testId: 'mock-qr-hw',
      },
    ])(
      'renders $name directly on AppFlow',
      async ({ name, params, testId }) => {
        const { getByTestId, navigationRef } = renderAppAtRoute({
          index: 0,
          routes: [{ name, params }],
        });

        await waitFor(() => {
          expect(getByTestId(testId)).toBeOnTheScreen();
          expect(navigationRef.getCurrentRoute()).toEqual(
            expect.objectContaining({ name, params }),
          );
        });
      },
    );

    describe.each([Routes.HW.CONNECT_QR_DEVICE, Routes.HW.CONNECT_LEDGER])(
      '%s from the hardware picker',
      (name) => {
        const openDevice = () =>
          renderAppAtRoute({
            index: 2,
            routes: [
              { name: Routes.ONBOARDING.HOME_NAV, key: 'caller' },
              { name: Routes.HW.CONNECT, key: 'picker' },
              { name },
            ],
          });

        it('inherits AppFlow presentation', () => {
          const { navigationRef } = openDevice();

          expect(navigationRef.getCurrentRoute()?.name).toBe(name);
          expect(navigationRef.getCurrentOptions()).toMatchObject({
            presentation: 'transparentModal',
            animation: 'none',
          });
        });

        it('returns to the same picker on Back', () => {
          const { navigationRef } = openDevice();

          act(() => navigationRef.goBack());

          expect(navigationRef.getCurrentRoute()?.key).toBe('picker');
        });

        it('returns to the original caller on completion', () => {
          const { navigationRef } = openDevice();

          act(() => navigationRef.dispatch(StackActions.pop(2)));

          expect(navigationRef.getCurrentRoute()?.key).toBe('caller');
        });
      },
    );

    it('handles the QR device reset on the navigator that owns HomeNav', async () => {
      const { getByTestId, navigationRef } = renderAppAtRoute({
        index: 1,
        routes: [
          { name: Routes.HW.CONNECT },
          { name: Routes.HW.CONNECT_QR_DEVICE },
        ],
      });
      await waitFor(() => expect(getByTestId('mock-qr-hw')).toBeOnTheScreen());

      act(() => {
        mockQrNavigation.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [{ name: Routes.ONBOARDING.HOME_NAV }],
          }),
        );
      });

      expect(navigationRef.getRootState()?.routes).toEqual([
        expect.objectContaining({ name: Routes.ONBOARDING.HOME_NAV }),
      ]);
      expect(getByTestId('mock-main')).toBeOnTheScreen();
    });

    it('renders the Login screen', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.ONBOARDING.LOGIN }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-login')).toBeTruthy();
      });
    });

    it('renders the OnboardingSuccessFlow', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.ONBOARDING.SUCCESS_FLOW }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-onboarding-success')).toBeTruthy();
      });
    });

    it('renders the ConfirmationRequestModal', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.CONFIRMATION_REQUEST_MODAL }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-confirm')).toBeTruthy();
      });
    });

    it('renders the LedgerTransactionModal', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.LEDGER_TRANSACTION_MODAL }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-ledger-tx')).toBeTruthy();
      });
    });

    it('renders the QRSigningTransactionModal', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.QR_SIGNING_TRANSACTION_MODAL }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-qr-sign')).toBeTruthy();
      });
    });

    it('renders the LedgerMessageSignModal', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.LEDGER_MESSAGE_SIGN_MODAL }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-ledger-msg')).toBeTruthy();
      });
    });

    it('renders the EditAccountName screen', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.EDIT_ACCOUNT_NAME }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-edit-name')).toBeTruthy();
      });
    });

    it('renders the AddNetwork screen', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.ADD_NETWORK }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-network-details')).toBeTruthy();
      });
    });

    it('renders the ProHub screen', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.PRO_HUB.ROOT }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-pro-hub')).toBeTruthy();
      });
    });

    it('registers the Money modal gateway at the root so Pro Hub can open it', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.PRO_HUB.MONEY_MODALS }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-money-modal-gateway')).toBeTruthy();
      });
    });

    it('renders the ProHubMembership screen', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.PRO_HUB.MEMBERSHIP }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-pro-hub-membership')).toBeTruthy();
      });
    });

    it('renders the ProHubEarned screen', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.PRO_HUB.EARNED }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-pro-hub-earned')).toBeTruthy();
      });
    });

    it('renders the ProHubCancelMembership screen', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.PRO_HUB.CANCEL_MEMBERSHIP }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-pro-hub-cancel-membership')).toBeTruthy();
      });
    });

    it.each([
      [Routes.PRO_HUB.MEMBERSHIP_VALUE, 'mock-pro-hub-membership-value'],
      [Routes.PRO_HUB.MONEY_EARNINGS, 'mock-pro-hub-money-earnings'],
      [Routes.PRO_HUB.CARD_EARNINGS, 'mock-pro-hub-card-earnings'],
      [Routes.PRO_HUB.SWAPS_EARNINGS, 'mock-pro-hub-swaps-earnings'],
      [Routes.PRO_HUB.PREDICT_EARNINGS, 'mock-pro-hub-predict-earnings'],
      [Routes.PRO_HUB.PERPS_EARNINGS, 'mock-pro-hub-perps-earnings'],
      [Routes.PRO_HUB.PRIORITY_SUPPORT, 'mock-pro-hub-priority-support'],
      [
        Routes.PRO_HUB.TRANSACTION_PROTECTION,
        'mock-pro-hub-transaction-protection',
      ],
    ])('renders the %s screen', async (routeName, mockTestId) => {
      const routeState = {
        index: 0,
        routes: [{ name: routeName }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId(mockTestId)).toBeTruthy();
      });
    });

    it('renders the OptionsSheet screen', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.OPTIONS_SHEET }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-options')).toBeTruthy();
      });
    });

    it('renders the MultichainAccountCellActions screen', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.MULTICHAIN_ACCOUNTS.ACCOUNT_CELL_ACTIONS }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-mc-actions')).toBeTruthy();
      });
    });

    it('renders the MaxBrowserTabsModal screen', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.MODAL.MAX_BROWSER_TABS_MODAL }],
      };

      const { toJSON } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(toJSON()).toBeTruthy();
      });
    });

    it('renders the ConfirmationSwitchAccountType screen', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.CONFIRMATION_SWITCH_ACCOUNT_TYPE }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-switch-account')).toBeTruthy();
      });
    });

    it('renders the ConfirmationPayWithModal screen', async () => {
      const routeState = {
        index: 0,
        routes: [{ name: Routes.CONFIRMATION_PAY_WITH_MODAL }],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-pay-with')).toBeTruthy();
      });
    });

    it('presents RevealPrivateCredential above AppFlow sheets', async () => {
      const routeState = {
        index: 1,
        routes: [
          { name: Routes.FOX_LOADER },
          { name: Routes.SETTINGS.REVEAL_PRIVATE_CREDENTIAL },
        ],
      };

      const { UNSAFE_root } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(
          UNSAFE_root.findAll(
            (node) =>
              node.props.stackPresentation === 'fullScreenModal' &&
              node.props.stackAnimation === 'slide_from_right',
          ),
        ).not.toHaveLength(0);
      });
    });

    it('registers the simple webview on AppFlow', async () => {
      const routeState = {
        index: 0,
        routes: [
          {
            name: Routes.WEBVIEW.MAIN,
            state: {
              index: 0,
              routes: [{ name: Routes.WEBVIEW.SIMPLE }],
            },
          },
        ],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-webview')).toBeOnTheScreen();
      });
    });

    it('registers the QR tab switcher on AppFlow', async () => {
      const routeState = {
        index: 1,
        routes: [{ name: Routes.FOX_LOADER }, { name: Routes.QR_TAB_SWITCHER }],
      };
      const store = configureMockStore()(initialState);
      const Providers = ({ children }: { children: React.ReactElement }) => (
        <NavigationContainer initialState={routeState}>
          <Provider store={store}>
            <UIMessengerProvider value={createMockUIMessenger()}>
              <ThemeContext.Provider value={mockTheme}>
                {children}
              </ThemeContext.Provider>
            </UIMessengerProvider>
          </Provider>
        </NavigationContainer>
      );

      const { UNSAFE_root } = render(<App />, { wrapper: Providers });

      await waitFor(() => {
        expect(
          UNSAFE_root.findAll(
            (node) =>
              node.props.stackPresentation === 'push' &&
              node.props.stackAnimation === 'slide_from_bottom',
          ),
        ).not.toHaveLength(0);
      });
    });
  });

  describe('isNetworkUiRedesignEnabled conditional rendering', () => {
    const renderAppAtRoute = (routeState: PartialState<NavigationState>) => {
      const mockStore = configureMockStore();
      const store = mockStore(initialState);

      const Providers = ({ children }: { children: React.ReactElement }) => (
        <NavigationContainer initialState={routeState}>
          <Provider store={store}>
            <ThemeContext.Provider value={mockTheme}>
              {children}
            </ThemeContext.Provider>
          </Provider>
        </NavigationContainer>
      );

      return render(<App />, { wrapper: Providers });
    };

    it('renders EditNetwork screen when isNetworkUiRedesignEnabled returns true', async () => {
      (isNetworkUiRedesignEnabled as jest.Mock).mockReturnValue(true);

      const routeState = {
        index: 0,
        routes: [
          {
            name: Routes.EDIT_NETWORK,
          },
        ],
      };

      const { getByTestId } = renderAppAtRoute(routeState);

      await waitFor(() => {
        expect(getByTestId('mock-network-details')).toBeTruthy();
      });
    });

    it('calls isNetworkUiRedesignEnabled during rendering', () => {
      (isNetworkUiRedesignEnabled as jest.Mock).mockReturnValue(false);

      const routeState = {
        index: 0,
        routes: [{ name: Routes.FOX_LOADER }],
      };

      renderAppAtRoute(routeState);

      expect(isNetworkUiRedesignEnabled).toHaveBeenCalled();
    });
  });

  describe('RootModalFlow screens rendering', () => {
    const renderAppWithModal = (
      modalScreen: string,
      params?: Record<string, unknown>,
    ) => {
      const mockStore = configureMockStore();
      const store = mockStore(initialState);

      const routeState = {
        index: 0,
        routes: [
          {
            name: Routes.MODAL.ROOT_MODAL_FLOW,
            params: {
              screen: modalScreen,
              ...(params ? { params } : {}),
            },
          },
        ],
      };

      const Providers = ({ children }: { children: React.ReactElement }) => (
        <NavigationContainer initialState={routeState}>
          <Provider store={store}>
            <ThemeContext.Provider value={mockTheme}>
              {children}
            </ThemeContext.Provider>
          </Provider>
        </NavigationContainer>
      );

      return render(<App />, { wrapper: Providers });
    };

    it('renders UpdateNeeded modal', async () => {
      const { toJSON } = renderAppWithModal(Routes.MODAL.UPDATE_NEEDED);

      await waitFor(() => {
        expect(toJSON()).toBeTruthy();
      });
    });

    it('renders TokenSort sheet', async () => {
      const { toJSON } = renderAppWithModal(Routes.SHEET.TOKEN_SORT);

      await waitFor(() => {
        expect(toJSON()).toBeTruthy();
      });
    });

    it('renders BasicFunctionality sheet', async () => {
      const { toJSON } = renderAppWithModal(Routes.SHEET.BASIC_FUNCTIONALITY);

      await waitFor(() => {
        expect(toJSON()).toBeTruthy();
      });
    });

    it('renders NetworkSelector sheet', async () => {
      const { toJSON } = renderAppWithModal(Routes.SHEET.NETWORK_SELECTOR);

      await waitFor(() => {
        expect(toJSON()).toBeTruthy();
      });
    });

    it('renders SDKLoading sheet', async () => {
      const { toJSON } = renderAppWithModal(Routes.SHEET.SDK_LOADING);

      await waitFor(() => {
        expect(toJSON()).toBeTruthy();
      });
    });

    it('renders ShowIpfs sheet', async () => {
      const { toJSON } = renderAppWithModal(Routes.SHEET.SHOW_IPFS);

      await waitFor(() => {
        expect(toJSON()).toBeTruthy();
      });
    });

    it('renders ShowNftDisplayMedia sheet', async () => {
      const { toJSON } = renderAppWithModal(
        Routes.SHEET.SHOW_NFT_DISPLAY_MEDIA,
      );

      await waitFor(() => {
        expect(toJSON()).toBeTruthy();
      });
    });

    it('renders TooltipModal sheet', async () => {
      const { toJSON } = renderAppWithModal(Routes.SHEET.TOOLTIP_MODAL);

      await waitFor(() => {
        expect(toJSON()).toBeTruthy();
      });
    });

    it('renders RampsServiceDisruptionModal sheet', async () => {
      const { getByTestId } = renderAppWithModal(
        Routes.SHEET.RAMPS_SERVICE_DISRUPTION_MODAL,
      );

      await waitFor(() => {
        expect(
          getByTestId('mock-ramps-service-disruption-modal'),
        ).toBeOnTheScreen();
      });
    });

    it('renders WalletActions modal', async () => {
      const { getByTestId } = renderAppWithModal(Routes.MODAL.WALLET_ACTIONS);

      await waitFor(() => {
        expect(getByTestId('mock-wallet-actions')).toBeOnTheScreen();
      });
    });

    it('renders DeleteWallet modal', async () => {
      const { getByTestId } = renderAppWithModal(Routes.MODAL.DELETE_WALLET);

      await waitFor(() => {
        expect(getByTestId('mock-delete-wallet')).toBeTruthy();
      });
    });

    it('renders AccountActions sheet', async () => {
      const { getByTestId } = renderAppWithModal(Routes.SHEET.ACCOUNT_ACTIONS);

      await waitFor(() => {
        expect(getByTestId('mock-account-actions')).toBeTruthy();
      });
    });

    it('renders FundActionMenu modal', async () => {
      const { getByTestId } = renderAppWithModal(Routes.MODAL.FUND_ACTION_MENU);

      await waitFor(() => {
        expect(getByTestId('mock-fund-menu')).toBeTruthy();
      });
    });

    it('renders TradeWalletActions modal', async () => {
      const { getByTestId } = renderAppWithModal(
        Routes.MODAL.TRADE_WALLET_ACTIONS,
      );

      await waitFor(() => {
        expect(getByTestId('mock-trade-actions')).toBeTruthy();
      });
    });
  });
});
