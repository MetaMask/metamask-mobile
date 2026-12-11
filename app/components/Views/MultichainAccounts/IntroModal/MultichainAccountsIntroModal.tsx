import React, { useCallback, useState, useEffect } from 'react';
import { ScrollView, View, StatusBar, ActivityIndicator } from 'react-native';
import {
  Text,
  ButtonIcon,
  TextVariant,
  IconName,
  TextColor,
  Button,
  ButtonVariant,
  ButtonBaseSize,
} from '@metamask/design-system-react-native';
import { useNavigation, useTheme } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { useDispatch } from 'react-redux';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { createAccountSelectorNavDetails } from '../../AccountSelector';
import { navigateWithDetails } from '../../../../util/navigation/navUtils';
import { strings } from '../../../../../locales/i18n';
import { setMultichainAccountsIntroModalSeen } from '../../../../actions/user';
import { useStyles } from '../../../../component-library/hooks';
import Routes from '../../../../constants/navigation/Routes';
import styleSheet from './MultichainAccountsIntroModal.styles';
import { MULTICHAIN_ACCOUNTS_INTRO_MODAL_TEST_IDS } from './MultichainAccountsIntroModal.testIds';
import Logger from '../../../../util/Logger';
import Engine from '../../../../core/Engine';
import { captureException } from '@sentry/react-native';
import LottieView from 'lottie-react-native';
import multichainAccountsIntro from '../../../../animations/Multichain_Accounts.json';
import AppConstants from '../../../../core/AppConstants';
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';

// Minimum timeout duration for wallet alignment process (2 seconds)
export const WALLET_ALIGNMENT_MINIMUM_TIMEOUT_MS = 2000;

const MultichainAccountsIntroModal = () => {
  const { styles, theme } = useStyles(styleSheet, { theme: useTheme() });
  const navigation = useNavigation<AppNavigationProp>();
  const dispatch = useDispatch();
  const [isAligning, setIsAligning] = useState(false);
  const [isInitialAlignmentRunning, setIsInitialAlignmentRunning] =
    useState(true);

  // Store the alignWallets promise so it can be reused
  const alignWalletsPromise = React.useMemo(
    () => Engine.context.MultichainAccountService.alignWallets(),
    [],
  );

  // Start alignment process when modal is displayed
  useEffect(() => {
    const startAlignment = async () => {
      try {
        await alignWalletsPromise;
      } catch (error) {
        Logger.error(
          error as Error,
          'Error aligning wallet in multichain accounts intro modal',
        );
        captureException(error as Error);
      } finally {
        setIsInitialAlignmentRunning(false);
      }
    };

    startAlignment();
  }, [alignWalletsPromise]);

  // Custom label component that shows both text and loading spinner
  const renderButtonLabel = () => {
    if (isAligning) {
      return (
        <View style={styles.loadingButtonLabel}>
          <ActivityIndicator
            size="small"
            color={theme.colors.info.inverse}
            style={styles.loadingSpinner}
          />
          <Text variant={TextVariant.BodyMd} color={TextColor.InfoInverse}>
            {strings('multichain_accounts.intro.setting_up_accounts')}
          </Text>
        </View>
      );
    }
    return strings('multichain_accounts.intro.view_accounts_button');
  };

  const handleClose = useCallback(() => {
    dispatch(setMultichainAccountsIntroModalSeen(true));
    navigation.goBack();
  }, [navigation, dispatch]);

  const handleViewAccounts = useCallback(async () => {
    if (isAligning) return;

    setIsAligning(true);

    try {
      // Wait for both the alignment promise and minimum timeout
      await Promise.all([
        alignWalletsPromise,
        new Promise<void>((resolve) => {
          setTimeout(() => resolve(), WALLET_ALIGNMENT_MINIMUM_TIMEOUT_MS);
        }),
      ]);
    } catch {
      // No need to capture exception here, it's already captured in useEffect
      // Still proceed to accounts even if there's an error
    } finally {
      dispatch(setMultichainAccountsIntroModalSeen(true));
      setIsAligning(false);
      navigation.goBack();
      navigateWithDetails(navigation, createAccountSelectorNavDetails({}));
    }
  }, [navigation, dispatch, isAligning, alignWalletsPromise]);

  const handleLearnMore = useCallback(() => {
    navigation.navigate(Routes.BROWSER.HOME, {
      newTabUrl: AppConstants.URLS.MULTICHAIN_ACCOUNTS,
      timestamp: Date.now(),
    });
  }, [navigation]);

  return (
    <View style={styles.screen}>
      <StatusBar
        barStyle="dark-content"
        backgroundColor="transparent"
        translucent
      />
      <View style={styles.container}>
        <View style={styles.header}>
          <Text
            variant={TextVariant.BodyMd}
            style={styles.title}
            testID={MULTICHAIN_ACCOUNTS_INTRO_MODAL_TEST_IDS.TITLE}
          >
            {strings('multichain_accounts.intro.title')}
          </Text>
          {!isInitialAlignmentRunning && (
            <CapsuleGlass className="size-10 justify-center">
              <ButtonIcon
                onPress={isAligning ? undefined : handleClose}
                iconName={IconName.Close}
                testID={MULTICHAIN_ACCOUNTS_INTRO_MODAL_TEST_IDS.CLOSE_BUTTON}
                disabled={isAligning}
              />
            </CapsuleGlass>
          )}
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <LottieView
            style={styles.imagePlaceholder}
            autoPlay
            loop
            source={multichainAccountsIntro}
            testID={MULTICHAIN_ACCOUNTS_INTRO_MODAL_TEST_IDS.IMAGE_PLACEHOLDER}
          />

          <View style={styles.section}>
            <Text
              variant={TextVariant.HeadingMd}
              style={styles.sectionTitle}
              testID={MULTICHAIN_ACCOUNTS_INTRO_MODAL_TEST_IDS.SECTION_1_TITLE}
            >
              {strings('multichain_accounts.intro.section_1_title')}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
              style={styles.sectionDescription}
              testID={
                MULTICHAIN_ACCOUNTS_INTRO_MODAL_TEST_IDS.SECTION_1_DESCRIPTION
              }
            >
              {strings('multichain_accounts.intro.section_1_description')}
            </Text>

            <Text
              variant={TextVariant.HeadingMd}
              style={styles.sectionTitle}
              testID={MULTICHAIN_ACCOUNTS_INTRO_MODAL_TEST_IDS.SECTION_2_TITLE}
            >
              {strings('multichain_accounts.intro.section_2_title')}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              style={styles.sectionDescription}
              color={TextColor.TextAlternative}
              testID={
                MULTICHAIN_ACCOUNTS_INTRO_MODAL_TEST_IDS.SECTION_2_DESCRIPTION
              }
            >
              {strings('multichain_accounts.intro.section_2_description')}
            </Text>
          </View>
        </ScrollView>

        <View style={styles.buttonsContainer}>
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonBaseSize.Lg}
            isFullWidth
            onPress={handleViewAccounts}
            isDisabled={isAligning}
            testID={
              MULTICHAIN_ACCOUNTS_INTRO_MODAL_TEST_IDS.VIEW_ACCOUNTS_BUTTON
            }
          >
            {renderButtonLabel()}
          </Button>
          <Button
            variant={ButtonVariant.Tertiary}
            size={ButtonBaseSize.Lg}
            isFullWidth
            onPress={handleLearnMore}
            testID={MULTICHAIN_ACCOUNTS_INTRO_MODAL_TEST_IDS.LEARN_MORE_BUTTON}
          >
            {strings('multichain_accounts.intro.learn_more_button')}
          </Button>
        </View>
      </View>
    </View>
  );
};

export default MultichainAccountsIntroModal;
