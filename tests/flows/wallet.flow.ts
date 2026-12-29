import WalletView from '../page-objects/wallet/WalletView';
import NetworkView from '../page-objects/Settings/NetworksView';
import {
  createLogger,
  Gestures,
  Matchers,
  PlatformDetector,
  PortManager,
  ResourceType,
  sleep,
  Utilities,
} from '../framework';
import Assertions from '../framework/Assertions';
import NetworkEducationModal from '../page-objects/Network/NetworkEducationModal';
import {
  getAnvilPortForFixture,
  getGanachePortForFixture,
} from '../framework/fixtures/FixtureUtils';
import TermsOfUseModal from '../page-objects/Onboarding/TermsOfUseModal';
import CreatePasswordView from '../page-objects/Onboarding/CreatePasswordView';
import ImportWalletView from '../page-objects/Onboarding/ImportWalletView';
import OnboardingView from '../page-objects/Onboarding/OnboardingView';
import OnboardingSheet from '../page-objects/Onboarding/OnboardingSheet';
import Accounts from '../utils/Accounts';
import EnableDeviceNotificationsAlert from '../page-objects/Onboarding/EnableDeviceNotificationsAlert';
import ProtectYourWalletModal from '../page-objects/Onboarding/ProtectYourWalletModal';
import SkipAccountSecurityModal from '../page-objects/Onboarding/SkipAccountSecurityModal';
import ManualBackupStep1View from '../page-objects/Onboarding/ManualBackupStep1View';
import NetworkListModal from '../page-objects/Network/NetworkListModal';
import { CustomNetworks } from '../resources/networks.e2e';
import ToastModal from '../page-objects/wallet/ToastModal';
import {
  dismissAndroidSystemOverlaysPlaywright,
  dismissDeveloperMenuPlaywright,
  waitForAppReady,
} from './general.flow';
import LoginView from '../page-objects/wallet/LoginView';
import { getPasswordForScenario } from '../framework/utils/TestConstants';
import { resolveE2EWaitTimeoutMs } from '../framework/Constants';
import AppiumUtilities, {
  getDriver,
  isOptionalElementVisible,
} from '../framework/AppiumUtilities';
import AccountListBottomSheet from '../page-objects/wallet/AccountListBottomSheet';
import NetworkManager from '../page-objects/wallet/NetworkManager';
import TokensFullView from '../page-objects/wallet/HomeSections';
import { WalletViewSelectorsIDs } from '../../app/components/Views/Wallet/WalletView.testIds';
import { isPerformanceSuiteActive } from '../framework/ai-locator/PerformanceLocatorRecovery.ts';
import MetaMetricsOptInView from '../page-objects/Onboarding/MetaMetricsOptInView';
import OnboardingNotificationPermissionView from '../page-objects/Onboarding/OnboardingNotificationPermissionView';
import OnboardingInterestQuestionnaireView from '../page-objects/Onboarding/OnboardingInterestQuestionnaireView';
import ExperienceEnhancerBottomSheet from '../page-objects/Onboarding/ExperienceEnhancerBottomSheet';
import { ExistingUserSheetSelectorsIDs } from '../../app/components/Views/Notifications/PushNotificationOnboarding/ExistingUserSheet/ExistingUserSheet.testIds';
import { NewUserSheetSelectorsIDs } from '../../app/components/Views/Notifications/PushNotificationOnboarding/NewUserSheet/NewUserSheet.testIds';
import type { CurrentDeviceDetails } from '../framework/fixtures/playwright';
import {
  recordElapsedPhase,
  startPhase,
} from '../framework/telemetry/PhaseTimer.ts';
import { interruptingScreenGuard } from '../framework/interrupting-screens/InterruptingScreenGuard.ts';
import {
  isLoginScreenDisplayed,
  isWalletHomeReadyOnAndroidStable,
  isWalletHomeReadyOnAppium,
} from './wallet-home-readiness';
import { waitForWalletHomeReady } from './wallet-home-wait';

const logger = createLogger({
  name: 'WalletFlow',
});

const WALLET_HOME_INTENT = 'wait for wallet home';

const pollWalletHome = async (timeout: number): Promise<void> => {
  const isAndroid = PlatformDetector.isAndroid();
  const platform = isAndroid ? 'Android' : 'iOS';

  const ready = await waitForWalletHomeReady(
    {
      isReady: isWalletHomeReadyOnAppium,
      onNotReady: async () => {
        if (isAndroid) {
          await dismissAndroidSystemOverlaysPlaywright();
        }
      },
      dismissInterruption: () =>
        interruptingScreenGuard.dismissKnownScreen(WALLET_HOME_INTENT),
      sleep,
      now: () => Date.now(),
    },
    { timeoutMs: timeout },
  );
  if (ready) {
    logger.debug(`Wallet home ready on ${platform}`);
    return;
  }

  await interruptingScreenGuard.capturePageSource('wallet-home-timeout');
  throw new Error(
    `Wallet home not ready within ${timeout}ms (${platform} wallet readiness indicators not satisfied)`,
  );
};

/**
 * Waits for the wallet home screen to be ready after login.
 * On iOS, `wallet-screen` may exist but report `displayed === false` while
 * child indicators are visible — mirrors Detox `toExist` readiness checks.
 * On Android, polls login-hidden plus a displayed child (or the parent
 * container) and re-dismisses system overlays during the wait. Mere
 * `wallet-screen` hierarchy existence is not readiness — that node can sit
 * under the lock screen. Child chrome covers the post-Perps withdraw case
 * where the parent `isDisplayed` probe fails.
 *
 * A sheet that slides up after Unlock (e.g. Experience Enhancer) hides the
 * wallet chrome, so readiness can never pass while it is up. In performance
 * runs the interrupting-screen guard checks for known sheets after every
 * failed readiness pass, and a dismissal extends the deadline so readiness is
 * re-checked. On timeout it attaches the page source and gets one
 * dismiss-and-retry (AI fallback included).
 */
export const waitForWalletHomePlaywright = async (
  timeout: number = resolveE2EWaitTimeoutMs(30_000),
): Promise<void> =>
  interruptingScreenGuard.retryAfterInterruption(
    () => pollWalletHome(timeout),
    { intent: WALLET_HOME_INTENT, trigger: 'wait-failure' },
  );

const isUnlockedWalletHomeReady = async (): Promise<boolean> => {
  if (PlatformDetector.isAndroid()) {
    return isWalletHomeReadyOnAndroidStable();
  }
  if (!(await isWalletHomeReadyOnAppium())) {
    return false;
  }
  return !(await isLoginScreenDisplayed());
};

const LOGIN_APP_READY_PHASE = 'login_app_ready';
const LOGIN_WALLET_HOME_PHASE = 'login_wallet_home';

const completeUnlockedWalletHome = async (
  dismissPostLoginModals: () => Promise<void>,
): Promise<void> => {
  await recordElapsedPhase(LOGIN_WALLET_HOME_PHASE, () =>
    waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(30_000)),
  );
  await dismissPostLoginModals();
};

/**
 * Navigate to TokensFullView via the homepage Tokens section header so the
 * network filter control bar becomes accessible.
 */
export const navigateToTokensFullView = async (): Promise<void> => {
  await WalletView.tapOnNewTokensSection();
  await TokensFullView.waitForVisible();
};

/**
 * Navigate back from TokensFullView to the homepage and wait until wallet home
 * is ready. Back can leave wallet chrome mid-settle, which makes the next
 * Explore tab step burn its retry budget.
 */
export const navigateBackFromTokensFullView = async (): Promise<void> => {
  const backButton = Matchers.getElementByID(
    WalletViewSelectorsIDs.BACK_BUTTON,
  );
  await Gestures.waitAndTap(backButton, {
    elemDescription: 'Back button (return from TokensFullView)',
  });
  await waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(20_000));
};

/**
 * Open the network manager from the redesigned homepage. The
 * TOKEN_NETWORK_FILTER control only exists in TokensFullView, so this
 * navigates there first, then opens the network manager sheet.
 */
export const openNetworkManagerFromHomepage = async (): Promise<void> => {
  await navigateToTokensFullView();
  await Gestures.waitAndTap(NetworkManager.openNetworkManagerButton, {
    elemDescription: 'Open Network Manager Button (from TokensFullView)',
    timeout: 10_000,
  });
  await NetworkManager.waitForNetworkManagerToLoad();
};

/**
 * Opens the account list when nested navigation (e.g. AddressList / AccountDetails)
 * may have hidden the tab bar or wallet chrome. Backs out until wallet home or
 * the list is reachable, then taps the identicon if needed.
 */
export const ensureAccountListOpenPlaywright = async (
  timeout: number = resolveE2EWaitTimeoutMs(30_000),
): Promise<void> => {
  const deadline = Date.now() + timeout;
  // Performance prefers the add-account control (more reliable with A/B chrome).
  // Smoke keeps the classic account-list container selector.
  const accountListVisibleMarker = isPerformanceSuiteActive()
    ? AccountListBottomSheet.addAccountButton
    : AccountListBottomSheet.accountList;

  while (Date.now() < deadline) {
    try {
      await Assertions.expectElementToBeVisible(accountListVisibleMarker, {
        timeout: 1_500,
        description: 'Account list',
      });
      return;
    } catch {
      // list not visible yet
    }

    if (await isWalletHomeReadyOnAppium()) {
      if (PlatformDetector.isAndroid()) {
        await dismissAndroidSystemOverlaysPlaywright();
      }
      await WalletView.tapIdenticon();
      try {
        // Keep each tap attempt short so we can re-tap if wallet chrome is still settling.
        await Assertions.expectElementToBeVisible(accountListVisibleMarker, {
          timeout: 3_000,
          description: 'Account list should open from wallet home',
        });
        return;
      } catch {
        await sleep(250);
        continue;
      }
    }

    if (PlatformDetector.isAndroid()) {
      await dismissAndroidSystemOverlaysPlaywright();
    }

    try {
      await getDriver().back();
    } catch {
      // ignore transient back failures
    }
    await sleep(300);
  }

  throw new Error(`Account list not open within ${timeout}ms`);
};

/**
 * Returns to wallet home from nested account flows (AddressList, AccountDetails,
 * or an account-list overlay that hides wallet chrome).
 */
export const dismissToWalletHomePlaywright = async (
  timeout: number = resolveE2EWaitTimeoutMs(60_000),
): Promise<void> => {
  const deadline = Date.now() + timeout;

  while (Date.now() < deadline) {
    if (await isWalletHomeReadyOnAppium()) {
      return;
    }

    if (PlatformDetector.isAndroid()) {
      await dismissAndroidSystemOverlaysPlaywright();
    }

    try {
      await Assertions.expectElementToBeVisible(
        AccountListBottomSheet.accountList,
        { timeout: 1_500, description: 'Account list overlay' },
      );
      await getDriver().back();
      await sleep(500);
      continue;
    } catch {
      // not showing account list
    }

    try {
      await getDriver().back();
    } catch {
      // ignore transient back failures
    }
    await sleep(300);
  }

  throw new Error(`Wallet home not reached within ${timeout}ms`);
};

const validAccount = Accounts.getValidAccount();
const SEEDLESS_ONBOARDING_ENABLED =
  process.env.SEEDLESS_ONBOARDING_ENABLED === 'true' ||
  process.env.SEEDLESS_ONBOARDING_ENABLED === undefined;

/**
 * Gets the localhost URL for Ganache/Anvil network connection.
 * Must be called at runtime (not at module load time) to ensure port is allocated.
 */
const getLocalhostUrl = () => {
  // Check which local node is running
  const anvilPort = PortManager.getInstance().getPort(ResourceType.ANVIL);
  const ganachePort = PortManager.getInstance().getPort(ResourceType.GANACHE);

  let port: number;

  if (PlatformDetector.isAndroid()) {
    // Android: Must use fallback port (adb reverse maps fallback→actual)
    // Example: adb reverse tcp:8545 tcp:45466 means device connects to 8545, reaches host's 45466
    port = anvilPort
      ? getAnvilPortForFixture()
      : ganachePort
        ? getGanachePortForFixture()
        : getAnvilPortForFixture();
  } else {
    // iOS: Use actual allocated port directly (no port forwarding needed)
    port = anvilPort || ganachePort || getAnvilPortForFixture();
  }

  return `http://localhost:${port}/`;
};

/**
 * Adds the Localhost network to the user's network list.
 *
 * @async
 * @function addLocalhostNetwork
 * @returns {Promise<void>} Resolves when the Localhost network is added to the user's network list.
 */
export const addLocalhostNetwork = async (): Promise<void> => {
  // Access network list from wallet view (network switcher)
  await WalletView.tapNetworksButtonOnNavBar();

  await Assertions.expectElementToBeVisible(NetworkView.networkContainer, {
    description: 'Network Container should be visible',
  });

  await NetworkView.tapAddNetworkButton();
  await NetworkView.switchToCustomNetworks();

  await NetworkView.typeInNetworkName('Localhost');
  await NetworkView.typeInRpcUrl(getLocalhostUrl());
  await NetworkView.typeInChainId('1337');
  await NetworkView.typeInNetworkSymbol('ETH\n');

  if (PlatformDetector.isIOS()) {
    // await NetworkView.swipeToRPCTitleAndDismissKeyboard(); // Focus outside of text input field
    await NetworkView.tapRpcNetworkAddButton();
  }

  await Assertions.expectElementToBeVisible(NetworkEducationModal.container, {
    description: 'Network Education Modal should be visible',
  });
  await Assertions.expectElementToHaveText(
    NetworkEducationModal.networkName,
    'Localhost',
    {
      description: 'Network Name should be Localhost',
    },
  );
  await NetworkEducationModal.tapGotItButton();
  await Assertions.expectElementToNotBeVisible(
    NetworkEducationModal.container,
    {
      description: 'Network Education Modal should not be visible',
    },
  );
};

/**
 * Accepts the terms of use modal.
 * @async
 * @function acceptTermOfUse
 * @returns {Promise<void>} Resolves when the terms of use modal is accepted.
 */
export const acceptTermOfUse: () => Promise<void> = async () => {
  // tap on accept term of use screen
  await Assertions.expectElementToBeVisible(TermsOfUseModal.container, {
    description: 'Terms of Use Modal should be visible',
  });

  await TermsOfUseModal.tapScrollEndButton();
  await TermsOfUseModal.tapAgreeCheckBox();
  await TermsOfUseModal.tapAcceptButton();

  await Assertions.expectElementToNotBeVisible(TermsOfUseModal.container, {
    description: 'Terms of Use Modal should not be visible',
  });
};

/**
 * Closes various onboarding modals and dialogs.
 * @async
 * @function closeOnboardingModals
 * @param {boolean} [fromResetWallet=false] - Whether the onboarding is from a reset wallet flow.
 * @returns {Promise<void>} Resolves when the onboarding modals are closed.
 */
export const closeOnboardingModals = async (
  fromResetWallet = false,
): Promise<void> => {
  /**
   * These onboarding modals are becoming a bit wild. We need less of these so we don't
   * have to have all these workarounds in the tests
   */

  // Nothing to do here
  // We can add more logic here if we add more modals
  // that need to be closed after onboarding

  if (!fromResetWallet) {
    // Nothing to do here for now
  }
};

/**
 * Ceiling on how long probing for an optional sheet may take when it is absent.
 * See {@link isOptionalElementVisible}.
 */
const OPTIONAL_SHEET_MAX_ABSENT_MS = 2_000;

/** Max wait for the optional interest questionnaire to appear after MetaMetrics. */
const ONBOARDING_INTEREST_QUESTIONNAIRE_POLL_MS = 3_000;
const ONBOARDING_INTEREST_QUESTIONNAIRE_POLL_INTERVAL_MS = 250;

/**
 * Advances past the onboarding steps that follow MetaMetrics: the notification
 * permission screen and the optional interest questionnaire.
 * No-op when the app navigates straight to the wallet home (common on some builds/flags).
 */
export const dismissPostMetricsOnboardingSteps = async (): Promise<void> => {
  let deadline = Date.now() + ONBOARDING_INTEREST_QUESTIONNAIRE_POLL_MS;

  while (Date.now() < deadline) {
    try {
      if (await isWalletHomeReadyOnAppium()) {
        logger.debug(
          'Wallet home already visible; skipping interest questionnaire',
        );
        return;
      }

      if (
        await isOptionalElementVisible(
          async () => OnboardingNotificationPermissionView.skipButton,
          OPTIONAL_SHEET_MAX_ABSENT_MS,
        )
      ) {
        try {
          await OnboardingNotificationPermissionView.skip();
        } finally {
          // Android may invalidate the tapped element during navigation.
          // Still give the next route its full appearance window.
          deadline = Date.now() + ONBOARDING_INTEREST_QUESTIONNAIRE_POLL_MS;
        }
        continue;
      }

      if (
        await isOptionalElementVisible(
          () => OnboardingInterestQuestionnaireView.skipButton,
          OPTIONAL_SHEET_MAX_ABSENT_MS,
        )
      ) {
        await Gestures.waitAndTap(
          OnboardingInterestQuestionnaireView.skipButton,
          {
            timeout: isPerformanceSuiteActive() ? 2000 : 5000,
            checkForDisplayed: true,
            checkEnabled: true,
          },
        );
        await Assertions.expectElementToNotBeVisible(
          OnboardingInterestQuestionnaireView.skipButton,
          {
            timeout: isPerformanceSuiteActive() ? 2000 : 5000,
            description: 'Interest questionnaire skip should close',
          },
        );
        return;
      }
    } catch {
      // Stale element / screen transition while the next route loads.
    }
    await sleep(ONBOARDING_INTEREST_QUESTIONNAIRE_POLL_INTERVAL_MS);
  }

  logger.debug(
    'Onboarding Interest Questionnaire not shown within poll window; continuing',
  );
};

/**
 * Imports a wallet using a secret recovery phrase during the onboarding process.
 *
 * @async
 * @function importWalletWithRecoveryPhrase
 * @param {Object} [options={}] - Options for importing the wallet.
 * @param {string} [options.seedPhrase] - The secret recovery phrase to import the wallet. Defaults to a valid account's seed phrase.
 * @param {string} [options.password] - The password to set for the wallet. Defaults to a valid account's password.
 * @param {boolean} [options.optInToMetrics=true] - Whether to opt in to MetaMetrics. Defaults to true.
 * @param {boolean} [options.optInToMarketing=false] - Whether to opt in to marketing consent at Opt-in Metrics.
 * @param {boolean} [options.fromResetWallet=false] - Whether the import is from a reset wallet flow. Defaults to false.
 * @returns {Promise<void>} Resolves when the wallet import process is complete.
 */
export const importWalletWithRecoveryPhrase = async ({
  seedPhrase,
  password,
  optInToMetrics = true,
  optInToMarketing = false,
  fromResetWallet = false,
  stopAtNotificationPermission = false,
}: {
  seedPhrase?: string;
  password?: string;
  optInToMetrics?: boolean;
  optInToMarketing?: boolean;
  fromResetWallet?: boolean;
  stopAtNotificationPermission?: boolean;
}): Promise<void> => {
  // tap on import seed phrase button

  // OnboardingCarousel has been removed from the navigation flow
  // The app now starts directly with the Onboarding page

  await Assertions.expectElementToBeVisible(
    OnboardingView.existingWalletButton,
    {
      description: 'Have an existing wallet button should be visible',
    },
  );

  await OnboardingView.tapHaveAnExistingWallet();

  if (SEEDLESS_ONBOARDING_ENABLED) {
    await OnboardingSheet.tapImportSeedButton();
  }
  // should import wallet with secret recovery phrase
  await ImportWalletView.enterSecretRecoveryPhrase(
    seedPhrase ?? validAccount.seedPhrase,
  );
  await ImportWalletView.tapTitle();
  await ImportWalletView.tapContinueButton();

  await CreatePasswordView.enterPassword(password ?? validAccount.password);
  await CreatePasswordView.reEnterPassword(password ?? validAccount.password);
  await CreatePasswordView.tapCreatePasswordButton();
  await CreatePasswordView.tapPasswordWarningConfirmButton();

  if (!fromResetWallet) {
    await Assertions.expectElementToBeVisible(MetaMetricsOptInView.container, {
      description: 'MetaMetrics Opt-In should be visible',
    });
    if (!optInToMetrics) {
      await MetaMetricsOptInView.tapMetricsCheckbox();
    }

    if (optInToMarketing && optInToMetrics) {
      await MetaMetricsOptInView.tapMarketingCheckbox();
    }

    await MetaMetricsOptInView.tapAgreeButton();
  }
  if (stopAtNotificationPermission) {
    await Assertions.expectElementToBeVisible(
      OnboardingNotificationPermissionView.enableButton,
      {
        timeout: 15000,
        description: 'Notification consent is shown after wallet import',
      },
    );
    return;
  }
  // Notification consent follows OptinMetrics whether or not metrics were
  // accepted, so always advance past it (and the questionnaire when shown).
  await dismissPostMetricsOnboardingSteps();
  if (optInToMetrics) {
    await waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(15_000));
  }
  //'Should dismiss Enable device Notifications checks alert'
  await closeOnboardingModals(fromResetWallet);
};

/**
 * Skips the notifications device settings alert.
 * @async
 * @function skipNotificationsDeviceSettings
 * @returns {Promise<void>} Resolves when the notifications device settings alert is skipped.
 * // TODO: Can we fix this try catch logic?
 */
export const skipNotificationsDeviceSettings = async (): Promise<void> => {
  try {
    await Assertions.expectElementToBeVisible(
      EnableDeviceNotificationsAlert.stepOneContainer,
    );
    await EnableDeviceNotificationsAlert.tapOnEnableDeviceNotificationsButton();
    await Assertions.expectElementToNotBeVisible(
      EnableDeviceNotificationsAlert.stepOneContainer,
    );
  } catch {
    logger.error('The notification device alert modal is not visible');
  }
};

/**
 * Dismisses the protect your wallet modal.
 * @async
 * @function dismissProtectYourWalletModal
 * @returns {Promise<void>} Resolves when the protect your wallet modal is dismissed.
 */
export const dismissProtectYourWalletModal = async (): Promise<void> => {
  try {
    await Assertions.expectElementToBeVisible(
      ProtectYourWalletModal.collapseWalletModal,
    );
    await ProtectYourWalletModal.tapRemindMeLaterButton();
    await SkipAccountSecurityModal.tapIUnderstandCheckBox();
    await SkipAccountSecurityModal.tapSkipButton();
    await Assertions.expectElementToNotBeVisible(
      ProtectYourWalletModal.collapseWalletModal,
    );
  } catch {
    logger.error('The protect your wallet modal is not visible');
  }
};

/**
 * Automates the process of creating a new wallet during onboarding.
 *
 * Steps performed:
 * 1. Taps the 'Get Started' button on the onboarding carousel.
 * 2. Accepts the terms of use.
 * 3. Selects the 'Create Wallet' option.
 * 4. Handles MetaMetrics opt-in based on the provided option.
 * 5. Enters and confirms a password for the new wallet.
 * 6. Acknowledges understanding of password requirements.
 * 7. Proceeds through the 'Secure your wallet' screen, opting to be reminded later.
 * 8. Skips account security setup.
 * 9. Completes onboarding success flow.
 * 10. Dismisses device notification and automatic security check prompts.
 * 11. Handles 'Protect your wallet' modal and skips security setup again.
 * 12. Closes any remaining onboarding modals.
 *
 * @async
 * @param {Object} [options={}] - Configuration options for wallet creation.
 * @param {boolean} [options.optInToMetrics=true] - Whether to opt in to MetaMetrics analytics.
 * @param {boolean} [options.optInToMarketing=false] - Whether to opt in to marketing consent at Opt-in Metrics.
 * @returns {Promise<void>} Resolves when the wallet creation flow is complete.
 */
export const CreateNewWallet = async ({
  optInToMetrics = true,
  optInToMarketing = false,
}: {
  optInToMetrics?: boolean;
  optInToMarketing?: boolean;
} = {}): Promise<void> => {
  //'should create new wallet'
  await OnboardingView.tapCreateWallet();

  if (SEEDLESS_ONBOARDING_ENABLED) {
    await Assertions.expectElementToBeVisible(OnboardingSheet.container, {
      description: 'Onboarding Sheet should be visible',
    });
    await OnboardingSheet.tapImportSeedButton();
  }

  await Assertions.expectElementToBeVisible(CreatePasswordView.container, {
    description: 'Create Password View should be visible',
  });

  await CreatePasswordView.enterPassword(validAccount.password);
  await CreatePasswordView.reEnterPassword(validAccount.password);
  await CreatePasswordView.tapCreatePasswordButton();
  await CreatePasswordView.tapPasswordWarningConfirmButton();

  // Check that we are on the Manual Backup Step 1 screen
  await Assertions.expectElementToBeVisible(ManualBackupStep1View.container, {
    description: 'Manual Backup Step 1 View should be visible',
  });
  await ManualBackupStep1View.tapOnRemindMeLaterButton();

  await Assertions.expectElementToBeVisible(MetaMetricsOptInView.container, {
    description: 'MetaMetrics Opt-In should be visible',
  });
  if (!optInToMetrics) {
    await MetaMetricsOptInView.tapMetricsCheckbox();
  }

  if (optInToMarketing && optInToMetrics) {
    await MetaMetricsOptInView.tapMarketingCheckbox();
  }

  await MetaMetricsOptInView.tapAgreeButton();

  // Notification consent follows OptinMetrics whether or not metrics were
  // accepted, so always advance past it (and the questionnaire when shown).
  await dismissPostMetricsOnboardingSteps();
  if (optInToMetrics) {
    // iOS Appium: wallet-screen often exists but reports displayed=false; use readiness helpers.
    await waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(15_000));
  }

  await closeOnboardingModals(false);
  // Dismissing to protect your wallet modal
  await dismissProtectYourWalletModal();
};

/**
 * Switches to the Sepolia network.
 *
 * @async
 * @function switchToSepoliaNetwork
 * @returns {Promise<void>} Resolves when the Sepolia network is switched to.
 */
export const switchToSepoliaNetwork = async (): Promise<void> => {
  await WalletView.tapNetworksButtonOnNavBar();
  await NetworkListModal.scrollToBottomOfNetworkList();
  await NetworkListModal.tapTestNetworkSwitch();
  await NetworkListModal.scrollToBottomOfNetworkList();
  await Assertions.expectToggleToBeOn(NetworkListModal.testNetToggle);
  await NetworkListModal.changeNetworkTo(
    CustomNetworks.Sepolia.providerConfig.nickname,
  );
  await Assertions.expectElementToBeVisible(NetworkEducationModal.container);
  await Assertions.expectElementToHaveText(
    NetworkEducationModal.networkName,
    CustomNetworks.Sepolia.providerConfig.nickname,
  );
  await NetworkEducationModal.tapGotItButton();
  await Assertions.expectElementToNotBeVisible(NetworkEducationModal.container);
  try {
    await Assertions.expectElementToBeVisible(
      ToastModal.designSystemContainer,
      { description: 'Network toast visible after switching to Sepolia' },
    );
    await Assertions.expectElementToNotBeVisible(
      ToastModal.designSystemContainer,
      { description: 'Network toast dismissed after switching to Sepolia' },
    );
  } catch {
    logger.error('Toast is not visible');
  }
};

/**
 * Wait for app readiness and retry logic to handle rehydration flakiness.
 * Logs into the application using the provided password or a default password.
 *
 * @async
 * @function loginToApp
 * @param {string} [password] - The password to use for login. If not provided, defaults to '123123123'.
 * @returns {Promise<void>} A promise that resolves when the login process is complete.
 * @throws {Error} Throws an error if the login view container or password input is not visible after all retries.
 */
export const loginToApp = async (password?: string): Promise<void> => {
  const PASSWORD = password ?? '123123123';

  // Wait for app to complete rehydration ONCE before attempting login
  await waitForAppReady();

  await Utilities.executeWithRetry(
    async () => {
      await Assertions.expectElementToBeVisible(LoginView.container, {
        description: 'Login View container should be visible',
      });
      await Assertions.expectElementToBeVisible(LoginView.passwordInput, {
        description: 'Login View password input should be visible',
      });

      await LoginView.enterPassword(PASSWORD);

      await Assertions.expectElementToBeVisible(WalletView.container, {
        description: 'Wallet container should be visible after login',
        timeout: 15000,
      });

      // SUCCESS: Verify wallet is stable (not flickering back to login)
      await sleep(1000);
      await Assertions.expectElementToBeVisible(WalletView.container, {
        description: 'Wallet container should remain visible',
        timeout: 2000,
      });
    },
    {
      timeout: 45000,
      interval: 3000,
      description: 'login to app after rehydration',
    },
  );
};

// Playwright (appium specific functions)
// -----------------------------------------
/**
 * Dismisses the push notification opt-in sheet for existing users, if it appears.
 * This sheet may appear after login and block navigation. It is safe to call
 * even when the sheet is not present — the function will silently no-op.
 */
export const dismissPushNotificationExistingUserSheet =
  async (): Promise<void> => {
    // The sheet is absent when notifications are pre-granted (e.g. Perps).
    // It has an existing-user and a new-user copy; both close with "Not now".
    let titleId: string | undefined;
    for (const id of [
      ExistingUserSheetSelectorsIDs.TITLE,
      NewUserSheetSelectorsIDs.TITLE,
    ]) {
      if (
        await isOptionalElementVisible(
          () => Matchers.getElementByID(id),
          OPTIONAL_SHEET_MAX_ABSENT_MS,
        )
      ) {
        titleId = id;
        break;
      }
    }
    if (!titleId) {
      return;
    }
    const sheetTitle = Matchers.getElementByID(titleId);

    try {
      try {
        const notNowById = Matchers.getElementByID(
          ExistingUserSheetSelectorsIDs.BUTTON_NOT_NOW,
        );
        await Gestures.waitAndTap(notNowById, { timeout: 5_000 });
      } catch {
        const notNowByText = Matchers.getElementByExactText('Not now');
        await Gestures.waitAndTap(notNowByText, { timeout: 5_000 });
      }

      await Assertions.expectElementToNotBeVisible(sheetTitle, {
        timeout: 10_000,
        description: 'Push notification existing user sheet should close',
      });
      logger.debug('Dismissed push notification existing user sheet');
    } catch {
      // Sheet present but dismiss failed — leave for caller / next attempt
    }
  };

/**
 * Closes the Predict GTM onboarding modal if "Not now" appears within 2s.
 * No-ops when the modal is absent (removed builds / flag off).
 * @returns true when dismissed, false when it did not appear in time
 */
export const closePredictModal = async (
  options: { timeoutMs?: number } = {},
): Promise<boolean> => {
  const timeoutMs = options.timeoutMs ?? 2_000;

  const modalPresent = await isOptionalElementVisible(
    () => Matchers.getElementByExactText('PREDICT AND WIN'),
    timeoutMs,
  );
  if (!modalPresent) {
    return false;
  }

  try {
    const notNow = Matchers.getElementByExactText('Not now');
    await Assertions.expectElementToBeVisible(notNow, {
      timeout: 2_000,
      description: 'Predict GTM Not now',
    });
    await Gestures.waitAndTap(notNow, {
      timeout: 2_000,
      checkForDisplayed: false,
      checkEnabled: false,
    });
    return true;
  } catch {
    return false;
  }
};

/**
 * Dismisses the marketing consent (Experience Enhancer) modal if it appears
 * after login. Safe to call when the modal is not shown.
 */
export const dismissExperienceEnhancerModal = async (): Promise<void> => {
  await ExperienceEnhancerBottomSheet.dismissIfPresent();
};

/**
 * Logs into the application using the provided password or a default password.
 *
 * Default fixtures suppress push / marketing pre-prompts, so smoke runs do
 * not probe or dismiss those sheets (MMQA-2214). Performance runs configure
 * the interrupting-screen guard, which watches for known sheets (e.g. the
 * Experience Enhancer consent that slides up ~2s after unlock on the
 * imported-wallet TestMu app) during a short settle window inside the `login`
 * phase, before `test_body` starts. Outside performance the settle is a no-op.
 *
 * @async
 * @function loginToAppPlaywright
 */
export const loginToAppPlaywright = async (
  options: { scenarioType?: string } = {},
): Promise<void> => {
  const { scenarioType = 'login' } = options;

  const startTestBody = async (): Promise<void> => {
    await interruptingScreenGuard.settle();
    startPhase('test_body');
  };

  const afterWalletHomeReady = async (): Promise<void> => {
    await completeUnlockedWalletHome(startTestBody);
  };

  startPhase('login');

  await dismissAndroidSystemOverlaysPlaywright();

  if (await isUnlockedWalletHomeReady()) {
    await afterWalletHomeReady();
    return;
  }

  const readyScreen = await recordElapsedPhase(LOGIN_APP_READY_PHASE, () =>
    waitForAppReady(resolveE2EWaitTimeoutMs(60_000)),
  );

  if (readyScreen === 'wallet') {
    await afterWalletHomeReady();
    return;
  }

  try {
    await Assertions.expectElementToBeVisible(LoginView.passwordInput, {
      description: 'Login password input',
      timeout: 3_000,
    });
  } catch {
    // Dev menu can overlay login on local builds — dismiss and retry once.
    await dismissDeveloperMenuPlaywright();
    await dismissAndroidSystemOverlaysPlaywright();
    await Assertions.expectElementToBeVisible(LoginView.passwordInput, {
      description: 'Login password input',
      timeout: 5_000,
    });
  }

  const password = getPasswordForScenario(scenarioType);
  // Type password and unlock
  await LoginView.enterPassword(password ?? '');
  await LoginView.tapLoginButton();

  await recordElapsedPhase(LOGIN_WALLET_HOME_PHASE, () =>
    waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(30_000)),
  );
  await startTestBody();
};

const MM_CONNECT_UNLOCK_ATTEMPTS = 3;
const MM_CONNECT_LOCK_GONE_TIMEOUT_MS = 10_000;

async function dismissUnlockBlockers(): Promise<void> {
  // Play services heads-up on google_apis CI emulators covers Unlock and
  // makes the control non-interactive until the banner is dismissed.
  AppiumUtilities.dismissAndroidHeadsUpNotifications();
  await dismissAndroidSystemOverlaysPlaywright();
}

async function isPasswordFieldVisible(): Promise<boolean> {
  try {
    return await Utilities.isElementVisible(LoginView.passwordInput, 500);
  } catch {
    return false;
  }
}

async function waitForLockScreenGone(timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!(await isPasswordFieldVisible())) {
      return true;
    }
    await sleep(300);
  }
  return false;
}

/**
 * Tap Unlock without waiting for UiAutomator2 "interactive" — heads-up banners
 * make that check fail for ~10s even when a plain tap would succeed.
 */
async function tapUnlockWithoutInteractiveWait(): Promise<void> {
  await Gestures.waitAndTap(LoginView.loginButton, {
    elemDescription: 'Login Button (MM Connect unlock)',
    checkForDisplayed: true,
    checkEnabled: true,
    waitForInteractive: false,
    timeout: 10_000,
  });
}

/**
 * If MetaMask's lock / login screen is showing, unlock with the e2e password.
 *
 * Prefer the password field over the outer login container — after a deeplink
 * the lock screen is often the only UI, and CI auto-lock hits right after
 * returning to MetaMask for dapp connect.
 *
 * Intentionally does NOT use full {@link loginToAppPlaywright}: after a connect
 * deeplink we expect the permission sheet (not wallet home).
 */
export const unlockIfLockScreenVisible = async (): Promise<void> => {
  await dismissUnlockBlockers();

  if (!(await isPasswordFieldVisible())) {
    return;
  }

  logger.debug('Lock screen detected; unlocking for MM Connect flow');
  const password = getPasswordForScenario('e2e') ?? '123123123';

  let lastError: unknown;
  for (let attempt = 0; attempt < MM_CONNECT_UNLOCK_ATTEMPTS; attempt++) {
    await dismissUnlockBlockers();

    try {
      await LoginView.enterPassword(password);
      await dismissUnlockBlockers();
      await tapUnlockWithoutInteractiveWait();

      if (await waitForLockScreenGone(MM_CONNECT_LOCK_GONE_TIMEOUT_MS)) {
        return;
      }
      lastError = new Error('Lock screen still visible after unlock tap');
    } catch (error) {
      lastError = error;
      logger.debug(
        `Unlock attempt ${attempt + 1} failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    await sleep(500);
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Failed to unlock MetaMask lock screen: ${String(lastError)}`);
};

/**
 * Wait for the wallet to be visible, then cycle the app twice to ensure all
 * account groups (including Solana) are created and syncing completes.
 * Must be called after login.
 */
export const ensureAccountGroupsFinishedLoading = async (
  currentDeviceDetails: CurrentDeviceDetails,
): Promise<void> => {
  await Assertions.expectElementToBeVisible(WalletView.container, {
    timeout: 15000,
  });
  await Gestures.terminateApp(currentDeviceDetails);
  await Gestures.activateApp(currentDeviceDetails);
  await loginToAppPlaywright();
  await Assertions.expectElementToBeVisible(WalletView.container, {
    timeout: 15000,
  });
  await WalletView.tapIdenticon();
  await AccountListBottomSheet.waitForAccountSyncToComplete();
  await Gestures.terminateApp(currentDeviceDetails);
  await Gestures.activateApp(currentDeviceDetails);
  await loginToAppPlaywright();
  await Assertions.expectElementToBeVisible(WalletView.container, {
    timeout: 15000,
  });
};

/**
 * Logs in (Appium), waits for the wallet, and opens the account list bottom sheet.
 */
export const loginAndOpenAccountList = async (
  options: {
    scenarioType?: string;
  } = {},
): Promise<void> => {
  await loginToAppPlaywright(options);

  // After skipping post-login modal probes, wallet chrome can still be settling
  // when the first identicon tap lands as a no-op — retry until the list opens.
  await ensureAccountListOpenPlaywright();
};

/**
 * Selects the account for the device based on the device-matrix.json file.
 * @param deviceName - The name of the device the test is running on to map
 * against the device-matrix.json file
 * @returns {Promise<void>} Resolves when the account is selected.
 * @throws {Error} Throws an error if the account name is not found for the device.
 */
export const selectAccountByDevice = async (
  deviceName: string,
): Promise<void> => {
  const accountName = AppiumUtilities.resolveDeviceAccount(deviceName);

  if (accountName === undefined) {
    throw new Error(`Account name not found for device: ${deviceName}`);
  }

  if (!accountName) {
    logger.info(
      `Device "${deviceName}" uses default Account 1 — skipping account switch`,
    );
    return;
  }

  logger.info(`Selecting account: ${accountName} for device: ${deviceName}`);

  await ensureAccountListOpenPlaywright();
  await AccountListBottomSheet.waitForAccountSyncToComplete();
  const isAccount3 = accountName === 'Account 3'; // Due to an issue with the account 3 being displayed as Account 3 (2)
  await AccountListBottomSheet.tapAccountByNameV2(accountName, !isAccount3);
};

/**
 * Completes the onboarding flow for importing a SRP.
 * @param srp - The SRP to import.
 * @returns {Promise<void>} Resolves when the onboarding flow for importing a SRP is complete.
 */
export const onboardingFlowImportSRPPlaywright = async (
  srp: string,
): Promise<void> => {
  await Assertions.expectElementToBeVisible(OnboardingView.newWalletButton);

  await OnboardingView.tapHaveAnExistingWallet();
  await Assertions.expectElementToBeVisible(OnboardingSheet.importSeedButton);

  await OnboardingSheet.tapImportSeedButton();
  await Assertions.expectElementToBeVisible(ImportWalletView.title);

  await ImportWalletView.typeSecretRecoveryPhrase(srp, true);

  await ImportWalletView.tapContinueButton();

  await CreatePasswordView.enterPassword(
    getPasswordForScenario('onboarding') ?? '',
  );
  await CreatePasswordView.reEnterPassword(
    getPasswordForScenario('onboarding') ?? '',
  );
  await CreatePasswordView.tapCreatePasswordButton();
  await CreatePasswordView.tapPasswordWarningConfirmButton();
  await Assertions.expectElementToBeVisible(MetaMetricsOptInView.iAgreeButton);
  await MetaMetricsOptInView.tapIAgreeButton();
  await dismissPostMetricsOnboardingSteps();
  await dismissPushNotificationExistingUserSheet();
  // Predict GTM is A/B — may sit on top of wallet home after Agree.
  await closePredictModal();

  await Assertions.expectElementToBeVisible(WalletView.container);
};
