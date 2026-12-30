import { createWebviewNavDetails } from '../../../util/navigation/webviewNavigation';
import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  Text,
  TextVariant,
  TextColor,
} from '@metamask/design-system-react-native';
import { useSelector } from 'react-redux';
import { Alert, TextInput, View, DimensionValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { ScreenshotDeterrent } from '../../UI/ScreenshotDeterrent';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { strings } from '../../../../locales/i18n';
import Device from '../../../util/device';
import { showImportPrivateKeyErrorAlert } from '../../../util/importPrivateKeyError';
import { useAppTheme } from '../../../util/theme';
import { createStyles } from './styles';
import { ImportAccountFromPrivateKeyIDs } from './ImportAccountFromPrivateKey.testIds';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { QRTabSwitcherScreens, type ScanSuccess } from '../QRTabSwitcher';
import Routes from '../../../constants/navigation/Routes';
import { useAccountsWithNetworkActivitySync } from '../../hooks/useAccountsWithNetworkActivitySync';
import { Authentication } from '../../../core';
import Button, {
  ButtonVariants,
  ButtonSize,
  ButtonWidthTypes,
} from '../../../component-library/components/Buttons/Button';
import TitleStandard from '../../../component-library/components-temp/TitleStandard';
import { selectSeedlessOnboardingAuthConnection } from '../../../selectors/seedlessOnboardingController';
import { AuthConnection } from '../../../core/OAuthService/OAuthInterface';
import {
  IMPORT_WALLET_PRIVATE_KEY_URL,
  IMPORT_WALLET_GUIDE_URL,
} from '../../../constants/urls';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../selectors/featureFlagController/glassHeaders';

/**
 * View that's displayed the first time a user receives funds
 */
const ImportPrivateKey = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const [privateKey, setPrivateKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [inputWidth, setInputWidth] = useState<DimensionValue | undefined>(
    Device.isAndroid() ? '99%' : undefined,
  );
  const navigation = useNavigation<AppNavigationProp>();
  const insets = useSafeAreaInsets();
  const mounted = useRef<boolean>(false);
  const { colors, themeAppearance, typography } = useAppTheme();
  const styles = createStyles(colors, typography);
  const footerStyle = useMemo(
    () => [styles.buttonWrapper, { marginBottom: insets.bottom, flex: 0 }],
    [insets.bottom, styles.buttonWrapper],
  );
  const { fetchAccountsWithActivity } = useAccountsWithNetworkActivitySync({
    onFirstLoad: false,
    onTransactionComplete: false,
  });
  const authConnection = useSelector(selectSeedlessOnboardingAuthConnection);

  const isSRP =
    authConnection !== AuthConnection.Apple &&
    authConnection !== AuthConnection.Google &&
    authConnection !== AuthConnection.Telegram;

  useEffect(() => {
    mounted.current = true;
    // Workaround https://github.com/facebook/react-native/issues/9958
    if (inputWidth) {
      setTimeout(() => {
        mounted.current && setInputWidth('100%');
      }, 100);

      return () => {
        mounted.current = false;
      };
    }
    // eslint-disable-next-line
  }, []);

  const learnMore = () =>
    navigation.navigate(
      ...createWebviewNavDetails({
        url: isSRP ? IMPORT_WALLET_PRIVATE_KEY_URL : IMPORT_WALLET_GUIDE_URL,
        title: strings('drawer.metamask_support'),
      }),
    );

  const dismiss = () => {
    navigation.goBack();
  };

  const goNext = async (scannedPrivateKey?: string) => {
    const privateKeyToProcess = scannedPrivateKey || privateKey;
    if (privateKeyToProcess === '') {
      Alert.alert(
        strings('import_private_key.error_title'),
        strings('import_private_key.error_empty_message'),
      );
      setLoading(false);
      return;
    }

    setLoading(true);
    // Import private key
    try {
      const isImported =
        await Authentication.importAccountFromPrivateKey(privateKeyToProcess);
      // no need to handle error here, password outdated state will trigger modal that force user to log out
      if (isImported) {
        navigation.navigate('ImportPrivateKeyView', {
          screen: 'ImportPrivateKeySuccess',
        });
        setPrivateKey('');
        fetchAccountsWithActivity();
      }
    } catch (e) {
      showImportPrivateKeyErrorAlert(e);
    } finally {
      setLoading(false);
    }
  };

  const onScanSuccess = async (data: ScanSuccess) => {
    if (data.private_key) {
      setPrivateKey(data.private_key);
      await goNext(data.private_key);
    } else if (data.seed) {
      Alert.alert(
        strings('wallet.error'),
        strings('wallet.logout_to_import_seed'),
      );
    } else {
      Alert.alert(
        strings('import_private_key.error_title'),
        strings('import_private_key.error_message'),
      );
    }
  };

  const scanPkey = () => {
    navigation.navigate(Routes.QR_TAB_SWITCHER, {
      initialScreen: QRTabSwitcherScreens.Scanner,
      disableTabber: true,
      onScanSuccess,
    });
  };

  return (
    <View style={styles.mainWrapper}>
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        includesTopInset
        backButtonProps={{
          onPress: dismiss,
          testID: ImportAccountFromPrivateKeyIDs.CLOSE_BUTTON,
        }}
      />
      <KeyboardAwareScrollView
        contentContainerStyle={styles.wrapper}
        style={styles.topOverlay}
        resetScrollToCoords={{ x: 0, y: 0 }}
        keyboardShouldPersistTaps="always"
        keyboardDismissMode="none"
        enableOnAndroid
        enableAutomaticScroll
        extraScrollHeight={100}
        showsVerticalScrollIndicator={false}
      >
        <View testID={ImportAccountFromPrivateKeyIDs.CONTAINER}>
          <TitleStandard
            title={strings('import_private_key.title')}
            bottomAccessory={
              <View style={styles.descriptionContainer}>
                {isSRP ? (
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                  >
                    {strings('import_private_key.description_srp')}{' '}
                    <Text
                      variant={TextVariant.BodyMd}
                      color={TextColor.PrimaryDefault}
                      onPress={learnMore}
                    >
                      {strings('import_private_key.learn_more')}
                    </Text>
                  </Text>
                ) : (
                  <>
                    <Text
                      variant={TextVariant.BodyMd}
                      color={TextColor.TextAlternative}
                    >
                      {strings('import_private_key.description_one')}
                    </Text>
                    <Text
                      variant={TextVariant.BodyMd}
                      color={TextColor.TextAlternative}
                      onPress={learnMore}
                    >
                      <Text
                        variant={TextVariant.BodyMd}
                        color={TextColor.PrimaryDefault}
                      >
                        {strings('import_private_key.learn_more')}{' '}
                      </Text>
                      {strings('import_private_key.learn_more_here')}
                    </Text>
                  </>
                )}
              </View>
            }
            className="px-4 pb-6 pt-3"
          />
          <View style={styles.bottom}>
            <TextInput
              value={privateKey}
              numberOfLines={3}
              multiline
              style={[styles.input, inputWidth ? { width: inputWidth } : {}]}
              onChangeText={setPrivateKey}
              testID={ImportAccountFromPrivateKeyIDs.PRIVATE_KEY_INPUT_BOX}
              // Multiline inputs default to inserting a newline. blurAndSubmit
              // keeps the previous blurOnSubmit behavior: Return blurs and submits.
              submitBehavior="blurAndSubmit"
              onSubmitEditing={() => goNext()}
              returnKeyType={'next'}
              placeholder={strings('import_private_key.subtitle')}
              placeholderTextColor={colors.text.muted}
              autoCapitalize={'none'}
              keyboardAppearance={themeAppearance}
            />
            <View style={styles.scanPkeyRow}>
              <Button
                onPress={scanPkey}
                label={strings('import_private_key.or_scan_a_qr_code')}
                variant={ButtonVariants.Link}
                size={ButtonSize.Lg}
              />
            </View>
          </View>
        </View>
      </KeyboardAwareScrollView>
      <View style={footerStyle}>
        <Button
          onPress={() => goNext()}
          label={strings('import_private_key.cta_text')}
          variant={ButtonVariants.Primary}
          size={ButtonSize.Lg}
          width={ButtonWidthTypes.Full}
          loading={loading}
          isDisabled={loading}
          testID={ImportAccountFromPrivateKeyIDs.IMPORT_BUTTON}
        />
      </View>
      <ScreenshotDeterrent enabled isSRP={false} />
    </View>
  );
};

export default ImportPrivateKey;
