import '../../../../../../tests/component-view/mocks';
import NetInfo from '@react-native-community/netinfo';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import Engine from '../../../../../core/Engine';
import { createEngineStateHarness } from '../../../../../../tests/component-view/helpers/createEngineStateHarness';
import { strings } from '../../../../../../locales/i18n';
import { describeForPlatforms } from '../../../../../../tests/component-view/platform';
import { getRouteProbeTestId } from '../../../../../../tests/component-view/render';
import {
  renderMoneyHomeMfa,
  renderMoneyHomeSrpBackupBanner,
  renderMoneyHomeVbaCard,
  renderMoneyHomeWithEarnings,
  restoreMoneyHomeTestState,
} from '../../../../../../tests/component-view/renderers/moneyHome';
import Routes from '../../../../../constants/navigation/Routes';
import { moneyMfaStore } from '../../../../../lib/Money/mfa/moneyMfaStore';
import { moneyAccountMigration } from '../../../../../lib/Money/mfa/moneyAccountMigration';
import {
  getMoneyHomeCardDevOverrideById,
  setMoneyHomeCardDevOverride,
} from '../../hooks/moneyHomeCardDevOverride';
import { MoneySrpBackupBannerTestIds } from '../../components/MoneySrpBackupBanner/MoneySrpBackupBanner.testIds';
import { MoneyMfaTestIds } from '../../components/MoneyMfa/MoneyMfa.testIds';
import { MoneyBalanceSummaryTestIds } from '../../components/MoneyBalanceSummary/MoneyBalanceSummary.testIds';
import { MoneyOnboardingCardTestIds } from '../../components/MoneyOnboardingCard/MoneyOnboardingCard.testIds';
import { MoneyActionButtonRowTestIds } from '../../components/MoneyActionButtonRow/MoneyActionButtonRow.testIds';
import {
  VBA_TEST_MUSD_ON_MONAD,
  VBA_TEST_USDC_ON_ETHEREUM,
  vbaTestBrlAbilities,
} from '../../../../../../tests/component-view/presets/vba';
import {
  EMPTY_VBA_ONBOARDING_SNAPSHOT,
  type VbaOnboardingSnapshot,
} from '../../../Ramp/Views/VirtualBankAccount/vbaOnboardingSnapshot';
import { KycRejectedSelectorsIDs } from '../../../KYC/Views/Status/KycRejected';
import { KycSumSubSelectorsIDs } from '../../../KYC/Views/SumSub/SumSubKyc';
import { MONEY_VBA_HOME_CARD_TEST_IDS } from '../../components/MoneyVbaHomeCard/MoneyVbaHomeCard.testIds';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import {
  clearMoneyEarningsApiMocks,
  setupMoneyEarningsApiMock,
} from '../../../../../../tests/component-view/api-mocking/moneyEarnings';
import { MoneyEarningsTestIds } from '../../components/MoneyEarnings/MoneyEarnings.testIds';
import { MoneyEarningsViewTestIds } from '../MoneyEarningsView/MoneyEarningsView.testIds';
import { MoneyHomeViewTestIds } from './MoneyHomeView.testIds';

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

const hydrateVbaOnboarding = Engine.context.RampsController
  .hydrateVbaOnboarding as jest.Mock;
const defaultHydrateVbaOnboarding =
  hydrateVbaOnboarding.getMockImplementation();
const launchProviderFlow = jest.mocked(
  Engine.context.KycController.launchProviderFlow,
);
const defaultLaunchProviderFlow = launchProviderFlow.getMockImplementation();

const hydratedSnapshot = (
  kycStatus: VbaOnboardingSnapshot['kycStatus'],
): VbaOnboardingSnapshot => ({
  ...EMPTY_VBA_ONBOARDING_SNAPSHOT,
  sessionExists: true,
  vendorDisclaimersComplete: true,
  sessionDisclaimersComplete: true,
  providerFlowStatus: 'submitted',
  kycStatus,
  autorampStatus: 'not_ready',
});

describeForPlatforms('MoneyHomeView SRP backup banner', () => {
  beforeEach(() => {
    setMoneyHomeCardDevOverride(null);
  });

  afterEach(() => {
    setMoneyHomeCardDevOverride(null);
  });

  it('renders exact localized copy for an eligible primary mnemonic Money account', async () => {
    const { getByTestId } = renderMoneyHomeSrpBackupBanner();

    await waitFor(() =>
      expect(
        getByTestId(MoneySrpBackupBannerTestIds.CONTAINER),
      ).toBeOnTheScreen(),
    );
    expect(getByTestId(MoneySrpBackupBannerTestIds.TITLE)).toHaveTextContent(
      strings('money.srp_backup_banner.title'),
    );
    expect(
      getByTestId(MoneySrpBackupBannerTestIds.DESCRIPTION),
    ).toHaveTextContent(strings('money.srp_backup_banner.description'));
    expect(
      getByTestId(MoneySrpBackupBannerTestIds.CTA_BUTTON),
    ).toHaveTextContent(strings('money.srp_backup_banner.cta'));
  });

  it('hides the SRP backup banner when its feature flag is disabled', async () => {
    const { getByTestId, queryByTestId } = renderMoneyHomeSrpBackupBanner({
      featureFlagEnabled: false,
    });

    await waitFor(() =>
      expect(getByTestId(MoneyBalanceSummaryTestIds.BALANCE)).toBeOnTheScreen(),
    );
    expect(
      queryByTestId(MoneySrpBackupBannerTestIds.CONTAINER),
    ).not.toBeOnTheScreen();
  });

  it('keeps a preloaded persisted dismissal hidden after a cold boot', async () => {
    const { getByTestId, queryByTestId } = renderMoneyHomeSrpBackupBanner({
      dismissed: true,
    });

    await waitFor(() =>
      expect(getByTestId(MoneyBalanceSummaryTestIds.BALANCE)).toBeOnTheScreen(),
    );
    expect(
      queryByTestId(MoneySrpBackupBannerTestIds.CONTAINER),
    ).not.toBeOnTheScreen();
  });

  it('permanently dismisses the banner through Redux when X is pressed', async () => {
    const { getByTestId, queryByTestId, store } =
      renderMoneyHomeSrpBackupBanner();
    await waitFor(() =>
      expect(
        getByTestId(MoneySrpBackupBannerTestIds.DISMISS_BUTTON),
      ).toBeOnTheScreen(),
    );

    fireEvent.press(getByTestId(MoneySrpBackupBannerTestIds.DISMISS_BUTTON));

    await waitFor(() =>
      expect(
        queryByTestId(MoneySrpBackupBannerTestIds.CONTAINER),
      ).not.toBeOnTheScreen(),
    );
    expect(store.getState().user.moneyAccountSrpBackupBannerDismissed).toBe(
      true,
    );
  });

  it('opens primary SRP backup when Back up now is pressed', async () => {
    const { getByTestId, store } = renderMoneyHomeSrpBackupBanner();
    await waitFor(() =>
      expect(
        getByTestId(MoneySrpBackupBannerTestIds.CTA_BUTTON),
      ).toBeOnTheScreen(),
    );

    fireEvent.press(getByTestId(MoneySrpBackupBannerTestIds.CTA_BUTTON));

    await waitFor(() =>
      expect(
        getByTestId(getRouteProbeTestId(Routes.SET_PASSWORD_FLOW.ROOT)),
      ).toBeOnTheScreen(),
    );
    expect(store.getState().user.moneyAccountSrpBackupBannerDismissed).toBe(
      false,
    );
  });

  it('shows the MFA setup card instead of the SRP backup banner when MFA is not set up', async () => {
    const originalMpcKeyringEnabled = process.env.MM_MONEY_MPC_KEYRING_ENABLED;
    process.env.MM_MONEY_MPC_KEYRING_ENABLED = 'true';

    try {
      const { getByTestId, queryByTestId } = renderMoneyHomeMfa();

      await waitFor(() =>
        expect(getByTestId(MoneyMfaTestIds.SETUP_CARD)).toBeOnTheScreen(),
      );
      expect(
        queryByTestId(MoneySrpBackupBannerTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    } finally {
      process.env.MM_MONEY_MPC_KEYRING_ENABLED = originalMpcKeyringEnabled;
    }
  });

  it('replaces VBA and onboarding cards when the SRP backup banner is eligible', async () => {
    const { getByTestId, queryByTestId } = renderMoneyHomeVbaCard('retry', {
      fundedMoneyAccount: true,
    });

    await waitFor(() =>
      expect(
        getByTestId(MoneySrpBackupBannerTestIds.CONTAINER),
      ).toBeOnTheScreen(),
    );
    expect(
      queryByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_retry.CONTAINER),
    ).not.toBeOnTheScreen();
    expect(
      queryByTestId(MoneyOnboardingCardTestIds.CONTAINER),
    ).not.toBeOnTheScreen();
  });

  it.each([
    [
      'social-login wallets',
      { socialLogin: true },
      MoneyBalanceSummaryTestIds.BALANCE,
    ],
    [
      'MPC Money accounts',
      { accountType: 'mpc' as const },
      MoneyBalanceSummaryTestIds.BALANCE,
    ],
    [
      'missing Money accounts',
      { accountType: 'missing' as const },
      MoneyBalanceSummaryTestIds.BALANCE_NO_ACCOUNT,
    ],
    [
      'a loading balance',
      { balance: 'loading' as const },
      MoneyBalanceSummaryTestIds.BALANCE_LOADING,
    ],
    [
      'a zero token total',
      { balance: 'zero' as const },
      MoneyBalanceSummaryTestIds.BALANCE,
    ],
  ])('hides the banner for %s', async (_scenario, options, settledTestId) => {
    const originalMpcKeyringEnabled = process.env.MM_MONEY_MPC_KEYRING_ENABLED;
    process.env.MM_MONEY_MPC_KEYRING_ENABLED = 'true';

    try {
      const { getByTestId, queryByTestId } =
        renderMoneyHomeSrpBackupBanner(options);

      await waitFor(() => expect(getByTestId(settledTestId)).toBeOnTheScreen());
      expect(
        queryByTestId(MoneySrpBackupBannerTestIds.CONTAINER),
      ).not.toBeOnTheScreen();
    } finally {
      process.env.MM_MONEY_MPC_KEYRING_ENABLED = originalMpcKeyringEnabled;
    }
  });

  it('lets a developer card override replace the eligible runtime banner', async () => {
    setMoneyHomeCardDevOverride(getMoneyHomeCardDevOverrideById('add_funds'));
    const { getByTestId, queryByTestId } = renderMoneyHomeSrpBackupBanner();

    await waitFor(() =>
      expect(
        getByTestId(MoneyOnboardingCardTestIds.CONTAINER),
      ).toBeOnTheScreen(),
    );
    expect(
      queryByTestId(MoneySrpBackupBannerTestIds.CONTAINER),
    ).not.toBeOnTheScreen();
  });
});

describeForPlatforms('MoneyHomeView VBA KYC card', () => {
  beforeEach(() => {
    hydrateVbaOnboarding.mockReset();
    hydrateVbaOnboarding.mockResolvedValue(hydratedSnapshot('none'));
    launchProviderFlow.mockReset();
    launchProviderFlow.mockResolvedValue('abandoned');
  });

  afterEach(() => {
    hydrateVbaOnboarding.mockReset();
    hydrateVbaOnboarding.mockImplementation(defaultHydrateVbaOnboarding);
    launchProviderFlow.mockReset();
    if (defaultLaunchProviderFlow) {
      launchProviderFlow.mockImplementation(defaultLaunchProviderFlow);
    }
  });

  it('opens the retry screen from the shared finish_verification CTA when KYC finalStatus is retry', async () => {
    hydrateVbaOnboarding.mockResolvedValue(hydratedSnapshot('retry'));

    const { findByTestId, getByTestId, queryByTestId, queryByText } =
      renderMoneyHomeVbaCard('retry');

    const retryCard = await findByTestId(
      MONEY_VBA_HOME_CARD_TEST_IDS.kyc_retry.CONTAINER,
    );

    expect(retryCard).toBeOnTheScreen();
    expect(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_retry.TITLE),
    ).toHaveTextContent(
      strings('money.vba_home_card.finish_verification.title'),
    );
    expect(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_retry.DESCRIPTION),
    ).toHaveTextContent(
      strings('money.vba_home_card.finish_verification.description'),
    );
    expect(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_retry.CTA_BUTTON),
    ).toHaveTextContent(strings('money.vba_home_card.finish_verification.cta'));
    expect(
      queryByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_decision.CONTAINER),
    ).not.toBeOnTheScreen();
    expect(
      queryByTestId(
        MONEY_VBA_HOME_CARD_TEST_IDS.kyc_decision.DISMISS_BUTTON as string,
      ),
    ).not.toBeOnTheScreen();
    expect(
      queryByText(strings('money.vba_home_card.kyc_decision.dismiss')),
    ).not.toBeOnTheScreen();

    fireEvent.press(
      getByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_retry.CTA_BUTTON),
    );

    await findByTestId(KycRejectedSelectorsIDs.RETRY_BUTTON);
    expect(getByTestId(KycRejectedSelectorsIDs.RETRY_BUTTON)).toHaveTextContent(
      strings('kyc.kyc_rejected.retry_button'),
    );
    expect(
      queryByTestId(KycRejectedSelectorsIDs.CONTACT_SUPPORT_BUTTON),
    ).not.toBeOnTheScreen();
    expect(
      queryByTestId(KycSumSubSelectorsIDs.CONTAINER),
    ).not.toBeOnTheScreen();
    // Try again on this screen is the only control that relaunches SumSub.
    expect(launchProviderFlow).not.toHaveBeenCalled();
  });

  it('dismisses the terminal card when KYC finalStatus is rejected', async () => {
    const { findByTestId, getByTestId, queryByTestId } =
      renderMoneyHomeVbaCard('rejected');

    expect(
      await findByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_decision.TITLE),
    ).toHaveTextContent(strings('money.vba_home_card.kyc_decision.title'));
    expect(
      queryByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_retry.CONTAINER),
    ).not.toBeOnTheScreen();

    fireEvent.press(
      getByTestId(
        MONEY_VBA_HOME_CARD_TEST_IDS.kyc_decision.DISMISS_BUTTON as string,
      ),
    );

    expect(
      queryByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_decision.CONTAINER),
    ).not.toBeOnTheScreen();
    expect(
      queryByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.kyc_retry.CONTAINER),
    ).not.toBeOnTheScreen();
  });
});

const rampsController = Engine.context.RampsController as unknown as {
  refreshCustomerAbilities?: jest.Mock;
};

describeForPlatforms('MoneyHomeView Identity verified card', () => {
  let cleanupEngineState: (() => void) | undefined;

  beforeEach(() => {
    // The abilities fetch is skipped offline, and view tests start offline.
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    rampsController.refreshCustomerAbilities = jest.fn();
  });

  afterEach(() => {
    cleanupEngineState?.();
    cleanupEngineState = undefined;
    netInfoMock.__resetMockNetInfo();
    delete rampsController.refreshCustomerAbilities;
  });

  it('shows the Identity verified card when MoonPay offers mUSD', async () => {
    const { findByTestId } = renderMoneyHomeVbaCard('approved', {
      vbaCustomerAbilities: vbaTestBrlAbilities([VBA_TEST_MUSD_ON_MONAD]),
    });

    expect(
      await findByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.identity_verified.TITLE),
    ).toHaveTextContent(strings('money.vba_home_card.identity_verified.title'));
    expect(rampsController.refreshCustomerAbilities).not.toHaveBeenCalled();
  });

  it('hides the Identity verified card once abilities show mUSD is not offered', async () => {
    const view = renderMoneyHomeVbaCard('approved', {
      vbaCustomerAbilities: vbaTestBrlAbilities([VBA_TEST_MUSD_ON_MONAD]),
    });
    expect(
      await view.findByTestId(
        MONEY_VBA_HOME_CARD_TEST_IDS.identity_verified.CONTAINER,
      ),
    ).toBeOnTheScreen();
    const ramps = createEngineStateHarness(view.store, 'RampsController');
    cleanupEngineState = ramps.cleanup;

    act(() => {
      ramps.publish({
        ...view.store.getState().engine.backgroundState.RampsController,
        vbaCustomerAbilities: vbaTestBrlAbilities([VBA_TEST_USDC_ON_ETHEREUM]),
      });
    });

    await waitFor(() => {
      expect(
        view.queryByTestId(
          MONEY_VBA_HOME_CARD_TEST_IDS.identity_verified.CONTAINER,
        ),
      ).not.toBeOnTheScreen();
    });
    expect(rampsController.refreshCustomerAbilities).not.toHaveBeenCalled();
  });

  it('fetches abilities once and holds the card while none are loaded', async () => {
    rampsController.refreshCustomerAbilities = jest
      .fn()
      .mockReturnValue(new Promise(() => undefined));

    const { queryByTestId } = renderMoneyHomeVbaCard('approved');

    await waitFor(() => {
      expect(rampsController.refreshCustomerAbilities).toHaveBeenCalledTimes(1);
    });
    expect(
      queryByTestId(MONEY_VBA_HOME_CARD_TEST_IDS.identity_verified.CONTAINER),
    ).not.toBeOnTheScreen();
  });
});

describeForPlatforms('MoneyHomeView 2-step verification', () => {
  const originalMpcKeyringEnabled = process.env.MM_MONEY_MPC_KEYRING_ENABLED;

  beforeEach(() => {
    process.env.MM_MONEY_MPC_KEYRING_ENABLED = 'true';
    moneyMfaStore.reset();
    moneyAccountMigration.reset();
  });

  afterEach(() => {
    process.env.MM_MONEY_MPC_KEYRING_ENABLED = originalMpcKeyringEnabled;
    moneyMfaStore.reset();
    moneyAccountMigration.reset();
  });

  const startSettingUp = () => {
    // The lifecycle controller isn't in the view-test Engine; keep the migration pending.
    Object.assign(Engine.context, {
      MoneyAccountLifecycleController: {
        startMigration: async () => new Promise(() => undefined),
        refresh: async () => undefined,
        state: { moneyAccounts: {} },
      },
    });
    act(() => {
      moneyAccountMigration.start().catch(() => undefined);
    });
  };

  it('opens the intro from the setup card when 2-step verification is not set up', async () => {
    const { findByTestId, getByTestId, queryByTestId } = renderMoneyHomeMfa();

    fireEvent.press(await findByTestId(MoneyMfaTestIds.SETUP_CARD_BUTTON));

    expect(
      await findByTestId(`route-${Routes.MONEY.MFA_INTRO}`),
    ).toBeOnTheScreen();
    expect(queryByTestId(MoneyMfaTestIds.HEADER_BADGE)).not.toBeOnTheScreen();
    expect(getByTestId(`route-${Routes.MONEY.MFA_INTRO}`)).toBeOnTheScreen();
  });

  it('opens the setting up sheet from Transfer while the Money account is set up', async () => {
    startSettingUp();
    const { findByTestId, queryByTestId } = renderMoneyHomeMfa();

    expect(
      await findByTestId(MoneyMfaTestIds.SETTING_UP_BANNER),
    ).toBeOnTheScreen();
    expect(queryByTestId(MoneyMfaTestIds.SETUP_CARD)).not.toBeOnTheScreen();

    fireEvent.press(
      await findByTestId(MoneyActionButtonRowTestIds.TRANSFER_BUTTON),
    );

    expect(
      await findByTestId(MoneyMfaTestIds.SETTING_UP_SHEET),
    ).toBeOnTheScreen();
  });

  it('opens the enabled sheet from the header badge when 2-step verification is on', async () => {
    moneyMfaStore.setState({ isMoneyAccountMfaEnabled: true });
    const { findByTestId, queryByTestId } = renderMoneyHomeMfa();

    fireEvent.press(await findByTestId(MoneyMfaTestIds.HEADER_BADGE));

    expect(await findByTestId(MoneyMfaTestIds.ENABLED_SHEET)).toBeOnTheScreen();
    expect(queryByTestId(MoneyMfaTestIds.SETUP_CARD)).not.toBeOnTheScreen();
  });

  it('shows the turned on confirmation once after setup finishes', async () => {
    moneyMfaStore.setState({
      isMoneyAccountMfaEnabled: true,
      hasUnseenEnabledConfirmation: true,
    });
    const { findByTestId } = renderMoneyHomeMfa();

    expect(await findByTestId(MoneyMfaTestIds.HEADER_BADGE)).toBeOnTheScreen();
    await waitFor(() =>
      expect(moneyMfaStore.getState().hasUnseenEnabledConfirmation).toBe(false),
    );
  });
});

describeForPlatforms('MoneyHomeView earnings history prefetch', () => {
  let historicalEarningsRequests: number;

  const observeHistoricalEarningsRequest = (): void => {
    historicalEarningsRequests += 1;
  };

  beforeEach(() => {
    historicalEarningsRequests = 0;
    netInfoMock.__setMockNetInfo({
      type: 'wifi',
      isInternetReachable: true,
    });
    setupMoneyEarningsApiMock({
      onRequest: observeHistoricalEarningsRequest,
    });
  });

  afterEach(() => {
    restoreMoneyHomeTestState();
    clearMoneyEarningsApiMocks();
    netInfoMock.__resetMockNetInfo();
  });

  it('reuses prefetched history when the user opens Earnings', async () => {
    const view = renderMoneyHomeWithEarnings();

    await waitFor(() => {
      expect(view.getByTestId(MoneyEarningsTestIds.HEADER)).toBeOnTheScreen();
      expect(historicalEarningsRequests).toBe(1);
    });

    fireEvent.press(view.getByTestId(MoneyEarningsTestIds.HEADER));

    await waitFor(() => {
      expect(
        view.getByTestId(MoneyEarningsViewTestIds.HERO_TOTAL),
      ).toBeOnTheScreen();
    });
    expect(historicalEarningsRequests).toBe(1);
  });

  it('waits for NetInfo to resolve before prefetching history', async () => {
    netInfoMock.__setMockNetInfo({
      type: 'unknown',
      isInternetReachable: null,
    });
    const view = renderMoneyHomeWithEarnings();

    await waitFor(() => {
      expect(view.getByTestId(MoneyEarningsTestIds.HEADER)).toBeOnTheScreen();
    });
    expect(historicalEarningsRequests).toBe(0);

    netInfoMock.__setMockNetInfo({
      type: 'wifi',
      isInternetReachable: true,
    });

    await waitFor(() => {
      expect(historicalEarningsRequests).toBe(1);
    });
  });

  it('waits until Earnings opens before fetching history on slow cellular', async () => {
    netInfoMock.__setMockNetInfo({
      type: 'cellular',
      isInternetReachable: true,
      details: { cellularGeneration: '3g' },
    });
    const view = renderMoneyHomeWithEarnings();

    await waitFor(() => {
      expect(view.getByTestId(MoneyEarningsTestIds.HEADER)).toBeOnTheScreen();
    });
    expect(historicalEarningsRequests).toBe(0);

    fireEvent.press(view.getByTestId(MoneyEarningsTestIds.HEADER));

    await waitFor(() => {
      expect(
        view.getByTestId(MoneyEarningsViewTestIds.HERO_TOTAL),
      ).toBeOnTheScreen();
    });
    expect(historicalEarningsRequests).toBe(1);
  });

  it('does not render Earnings or prefetch history when history is unavailable', async () => {
    const view = renderMoneyHomeWithEarnings({
      earningsHistoryEnabled: false,
    });

    await waitFor(() => {
      expect(
        view.getByTestId(MoneyHomeViewTestIds.CONTAINER),
      ).toBeOnTheScreen();
    });

    expect(
      view.queryByTestId(MoneyEarningsTestIds.HEADER),
    ).not.toBeOnTheScreen();
    expect(historicalEarningsRequests).toBe(0);
  });
});
