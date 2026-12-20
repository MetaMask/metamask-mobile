import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { KeyboardAvoidingView, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch } from 'react-redux';
import {
  StackActions,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { OnboardingScreenIds } from '../../../hooks/performance/onboardingPerformanceIds';
import { useScreenPerformance } from '../../../hooks/performance/useScreenPerformance';
import {
  Box,
  Label,
  TextColor,
  Text,
  TextVariant,
  FontWeight,
  TextField,
  ButtonSize,
  BoxAlignItems,
  BoxJustifyContent,
  TitleStandard,
  TextButton,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import FooterGlass from '../../../component-library/components-temp/FooterGlass';
import { wordlist } from '@metamask/scure-bip39/dist/wordlists/english';
import { strings } from '../../../../locales/i18n';
import trackErrorAsAnalytics from '../../../util/metrics/TrackError/trackErrorAsAnalytics';
import Engine from '../../../core/Engine';
import OnboardingFoxLoader from '../../UI/OnboardingFoxLoader/OnboardingFoxLoader';
import { ScreenshotDeterrent } from '../../UI/ScreenshotDeterrent';
import SecureContentView from '../../UI/SecureContentView';
import {
  MANUAL_BACKUP_STEPS,
  SEED_PHRASE,
  CONFIRM_PASSWORD,
  WRONG_PASSWORD_ERROR,
  ONBOARDING_SUCCESS_FLOW,
} from '../../../constants/onboarding';
import Routes from '../../../constants/navigation/Routes';
import { useTheme } from '../../../util/theme';
import { uint8ArrayToMnemonic } from '../../../util/mnemonic';
import { MetaMetricsEvents } from '../../../core/Analytics';
import type { ITrackingEvent } from '../../../core/Analytics/MetaMetrics.types';
import { Authentication } from '../../../core';
import { ManualBackUpStepsSelectorsIDs } from './ManualBackUpSteps.testIds';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import SeedPhraseConcealer from '../RevealPrivateCredential/components/SeedPhraseConcealer';
import { saveOnboardingEvent as saveEvent } from '../../../actions/onboarding';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import {
  createTrackFunction,
  handleSkipBackup,
  showSeedphraseDefinition,
} from '../../../util/onboarding/backupUtils';
import type { ManualBackupStep1RouteProp } from './ManualBackupStep1.types';
/**
 * View that's shown during the second step of
 * the backup seed phrase flow
 */
const ManualBackupStep1 = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const route = useRoute<ManualBackupStep1RouteProp>();
  const dispatch = useDispatch();
  const tw = useTailwind();

  const saveOnboardingEvent = useCallback(
    (event: ITrackingEvent) => {
      dispatch(saveEvent([event]));
    },
    [dispatch],
  );

  // Provided by ChoosePassword on the create-wallet hand-off; when present the
  // screen has nothing to load and must not flash the onboarding loader again.
  const seedPhrase = route?.params?.seedPhrase;

  const [seedPhraseHidden, setSeedPhraseHidden] = useState(true);
  const [password, setPassword] = useState('');
  const [warningIncorrectPassword, setWarningIncorrectPassword] = useState<
    string | undefined
  >(undefined);
  const [ready, setReady] = useState(Boolean(seedPhrase));
  const [view, setView] = useState(SEED_PHRASE);
  const [words, setWords] = useState<string[]>(seedPhrase ?? []);
  const [hasFunds, setHasFunds] = useState(false);
  const { themeAppearance } = useTheme();
  const { isEnabled: isMetricsEnabled } = useAnalytics();

  const backupFlow = route?.params?.backupFlow ?? false;
  const settingsBackup = route?.params?.settingsBackup ?? false;
  const isNewWallet = route?.params?.isNewWallet ?? false;
  // Settings- and wallet-details-started backups also pass `isNewWallet`, so
  // only the post-onboarding create flow is tagged as `create_wallet`.
  const isCreateWalletFlow = isNewWallet && !backupFlow && !settingsBackup;
  const keyringId = route?.params?.keyringId;
  const backupFlowContext = route?.params?.backupFlowContext;

  useScreenPerformance({
    screenId: OnboardingScreenIds.MANUAL_BACKUP_STEP1,
    contentReady: true,
    isEmpty: false,
    fullyDisplayed: ready,
  });

  const steps = MANUAL_BACKUP_STEPS;

  const showHeader = settingsBackup || backupFlow;

  const track = useMemo(
    () => createTrackFunction(saveOnboardingEvent),
    [saveOnboardingEvent],
  );

  const tryExportSeedPhrase = useCallback(
    async (pwd: string): Promise<string[]> => {
      if (isNewWallet && !keyringId) {
        throw new Error(
          'ManualBackupStep1: missing keyringId for new-wallet SRP export',
        );
      }
      const { KeyringController } = Engine.context;
      // Pass keyringId only when backing up a specific (non-primary) SRP so the
      // default primary-keyring export path is preserved.
      const uint8ArrayMnemonic = keyringId
        ? await KeyringController.exportSeedPhrase({ password: pwd }, keyringId)
        : await KeyringController.exportSeedPhrase({ password: pwd });
      return uint8ArrayToMnemonic(uint8ArrayMnemonic, wordlist).split(' ');
    },
    [isNewWallet, keyringId],
  );

  const showWhatIsSeedphrase = useCallback(() => {
    showSeedphraseDefinition({
      navigation,
      track,
      location: 'manual_backup_step_1',
    });
  }, [navigation, track]);

  useEffect(() => {
    let cancelled = false;

    const initializeSeedPhrase = async () => {
      if (seedPhrase) {
        setWords(seedPhrase);
        setReady(true);
        return;
      }

      let credentials: Awaited<ReturnType<typeof Authentication.getPassword>> =
        null;
      let exportError: unknown;
      let exportedWords: string[] | undefined;

      try {
        credentials = await Authentication.getPassword();
      } catch (e) {
        exportError = e;
      }

      if (cancelled) return;

      if (
        !exportError &&
        credentials &&
        typeof credentials.password === 'string'
      ) {
        try {
          exportedWords = await tryExportSeedPhrase(credentials.password);
        } catch (e) {
          exportError = e;
        }
      }

      if (cancelled) return;

      if (exportedWords) {
        setWords(exportedWords);
        if (!cancelled) {
          setReady(true);
        }
        return;
      }

      if (exportError) {
        trackErrorAsAnalytics(
          'ManualBackupStep1: SRP recovery failed',
          exportError instanceof Error
            ? exportError.message
            : JSON.stringify(exportError),
        );
      }

      setView(CONFIRM_PASSWORD);
      if (!cancelled) {
        setReady(true);
      }
    };

    initializeSeedPhrase();

    return () => {
      cancelled = true;
    };
  }, [seedPhrase, tryExportSeedPhrase]);

  useEffect(() => {
    // Check if user has funds
    if (Engine.hasFunds()) setHasFunds(true);
  }, []);

  const onPasswordChange = (pwd: string) => {
    setPassword(pwd);
  };

  const goNext = () => {
    navigation.navigate('ManualBackupStep2', {
      words,
      steps,
      backupFlow,
      settingsBackup,
      isNewWallet,
      keyringId,
      backupFlowContext,
    });
  };

  const skip = useCallback(async () => {
    // Post-onboarding create flow: the keyring already exists and is tracked as
    // not-backed-up, so just return to the wallet instead of running the
    // onboarding success reset.
    if (isNewWallet) {
      track(MetaMetricsEvents.WALLET_SECURITY_SKIP_CONFIRMED, {
        wallet_setup_type: 'new',
        ...(isCreateWalletFlow ? { source: 'create_wallet' } : {}),
      });
      navigation.dispatch(StackActions.popTo(Routes.ONBOARDING.HOME_NAV));
      if (!backupFlow && !settingsBackup) {
        const walletName = keyringId
          ? Engine.context.AccountTreeController?.state?.accountTree?.wallets?.[
              `entropy:${keyringId}`
            ]?.metadata?.name
          : undefined;
        toast({
          severity: ToastSeverity.Success,
          title: walletName
            ? strings('multichain_accounts.wallet_created_toast', {
                walletName,
              })
            : strings('multichain_accounts.wallet_created_toast_fallback'),
          showCloseButton: false,
        });
      }
      return;
    }

    await handleSkipBackup({
      navigation,
      routeParams: route.params,
      isMetricsEnabled,
      track,
      successFlow: ONBOARDING_SUCCESS_FLOW.NO_BACKED_UP_SRP,
    });
  }, [
    backupFlow,
    isCreateWalletFlow,
    isNewWallet,
    keyringId,
    navigation,
    route.params,
    isMetricsEnabled,
    settingsBackup,
    track,
  ]);

  const showRemindLater = useCallback(async () => {
    if (hasFunds && !isNewWallet) return;

    // Track skip initiation
    track(
      MetaMetricsEvents.WALLET_SECURITY_SKIP_INITIATED,
      isCreateWalletFlow ? { source: 'create_wallet' } : undefined,
    );

    await skip();
  }, [hasFunds, isCreateWalletFlow, isNewWallet, skip, track]);

  const revealSeedPhrase = () => {
    setSeedPhraseHidden(false);
    track(
      MetaMetricsEvents.WALLET_SECURITY_PHRASE_REVEALED,
      isCreateWalletFlow ? { source: 'create_wallet' } : {},
    );
  };

  const tryUnlockWithPassword = useCallback(
    async (pwd: string) => {
      setReady(false);
      let unlockError: unknown;
      let exportedSeedPhrase: string[] | undefined;

      try {
        exportedSeedPhrase = await tryExportSeedPhrase(pwd);
      } catch (e) {
        unlockError = e;
      }

      if (exportedSeedPhrase) {
        setWords(exportedSeedPhrase);
        setView(SEED_PHRASE);
      } else if (unlockError) {
        let msg = strings('reveal_credential.warning_incorrect_password');
        if (
          String(unlockError).toLowerCase() !==
          WRONG_PASSWORD_ERROR.toLowerCase()
        ) {
          msg = strings('reveal_credential.unknown_error');
        }
        setWarningIncorrectPassword(msg);
      }
      setReady(true);
    },
    [tryExportSeedPhrase],
  );

  const tryUnlock = useCallback(() => {
    if (password) {
      void tryUnlockWithPassword(password);
    }
  }, [password, tryUnlockWithPassword]);

  const renderSeedPhraseConcealer = () => (
    <SeedPhraseConcealer
      onReveal={revealSeedPhrase}
      testID={ManualBackUpStepsSelectorsIDs.BLUR_BUTTON}
    />
  );

  const renderConfirmPassword = () => (
    <KeyboardAvoidingView
      style={tw.style('flex-1 flex-row self-center')}
      behavior={'padding'}
    >
      <KeyboardAwareScrollView style={tw.style('flex-grow')} enableOnAndroid>
        <Box className="flex-1">
          <Box
            alignItems={BoxAlignItems.Start}
            marginBottom={5}
            className="flex-1"
          >
            <Box marginBottom={2}>
              <Label color={TextColor.TextDefault}>
                {strings('manual_backup_step_1.before_continiuing')}
              </Label>
            </Box>
            <Box className="relative w-full flex-col gap-0.5">
              <TextField
                placeholder={strings('manual_backup_step_1.password')}
                value={password}
                onChangeText={onPasswordChange}
                autoFocus
                inputProps={{
                  secureTextEntry: true,
                  onSubmitEditing: tryUnlock,
                  testID: ManualBackUpStepsSelectorsIDs.CONFIRM_PASSWORD_INPUT,
                  accessibilityLabel:
                    ManualBackUpStepsSelectorsIDs.CONFIRM_PASSWORD_INPUT,
                  keyboardAppearance: themeAppearance,
                  autoCapitalize: 'none',
                }}
              />
              {warningIncorrectPassword && (
                <Text
                  variant={TextVariant.BodyMd}
                  color={TextColor.ErrorDefault}
                >
                  {warningIncorrectPassword}
                </Text>
              )}
            </Box>
          </Box>
          <Box justifyContent={BoxJustifyContent.End} className="flex-1">
            <FooterGlass
              className="px-0 py-2"
              primaryButtonProps={{
                children: strings('manual_backup_step_1.confirm'),
                onPress: tryUnlock,
                size: ButtonSize.Lg,
                isDisabled: !password,
                testID: ManualBackUpStepsSelectorsIDs.SUBMIT_BUTTON,
              }}
            />
          </Box>
        </Box>
      </KeyboardAwareScrollView>
    </KeyboardAvoidingView>
  );

  const showRemindLaterButton =
    (isNewWallet || !hasFunds) && !backupFlow && !settingsBackup;

  const renderSeedphraseView = () => (
    <Box className="flex-1 justify-between">
      <Box
        className="flex-1 flex-col gap-6"
        testID={ManualBackUpStepsSelectorsIDs.STEP_1_CONTAINER}
      >
        <TitleStandard
          title={strings('manual_backup_step_1.action')}
          bottomLabel={
            <Text
              variant={TextVariant.BodySm}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextAlternative}
              className="flex-1"
            >
              {strings('manual_backup_step_1.description')}{' '}
              <TextButton
                variant={TextVariant.BodySm}
                onPress={showWhatIsSeedphrase}
                testID={ManualBackUpStepsSelectorsIDs.SEEDPHRASE_LINK}
              >
                {strings('manual_backup_step_1.what_is_srp')}
              </TextButton>
            </Text>
          }
        />
        {seedPhraseHidden ? (
          <Box className="min-h-[230px] flex-row rounded-xl border border-muted bg-default">
            {renderSeedPhraseConcealer()}
          </Box>
        ) : (
          <SecureContentView style={tw.style('w-full')}>
            <FlatList
              data={words}
              numColumns={3}
              keyExtractor={(_, index) => index.toString()}
              columnWrapperStyle={tw.style('gap-2')}
              contentContainerStyle={tw.style('gap-2')}
              renderItem={({ item, index }) => (
                <TextField
                  value={item}
                  isReadOnly
                  className="flex-1"
                  startAccessory={
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                      maxFontSizeMultiplier={1}
                    >
                      {index + 1}.
                    </Text>
                  }
                  inputElement={
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                      maxFontSizeMultiplier={1}
                      className="flex-1"
                      testID={`${ManualBackUpStepsSelectorsIDs.WORD_ITEM}-${index}`}
                    >
                      {item}
                    </Text>
                  }
                />
              )}
            />
          </SecureContentView>
        )}
      </Box>
      <FooterGlass
        className="px-0 py-2"
        primaryButtonProps={{
          children: strings('manual_backup_step_1.continue'),
          onPress: goNext,
          size: ButtonSize.Lg,
          isDisabled: seedPhraseHidden,
          testID: ManualBackUpStepsSelectorsIDs.CONTINUE_BUTTON,
        }}
        tertiaryButtonProps={
          showRemindLaterButton
            ? {
                children: strings('account_backup_step_1.remind_me_later'),
                onPress: showRemindLater,
                size: ButtonSize.Lg,
                testID: ManualBackUpStepsSelectorsIDs.REMIND_ME_LATER_BUTTON,
              }
            : undefined
        }
      />
    </Box>
  );

  if (!ready) {
    return <OnboardingFoxLoader />;
  }

  return (
    <SafeAreaView
      edges={{ bottom: 'additive' }}
      style={tw.style('bg-default flex-1')}
    >
      <HeaderStandardGlass
        isFloating={false}
        isNativeHeaderEnabled
        includesTopInset
        onBack={showHeader ? () => navigation.goBack() : undefined}
        backButtonProps={
          showHeader
            ? {
                testID: ManualBackUpStepsSelectorsIDs.BACK_BUTTON,
              }
            : undefined
        }
      />
      <Box className="flex-1 px-4">
        {view === SEED_PHRASE
          ? renderSeedphraseView()
          : renderConfirmPassword()}
      </Box>
      <ScreenshotDeterrent hasNavigation enabled isSRP />
    </SafeAreaView>
  );
};

export default ManualBackupStep1;
