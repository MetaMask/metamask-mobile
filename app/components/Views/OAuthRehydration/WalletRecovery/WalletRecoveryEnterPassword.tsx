import React, { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  ButtonIcon,
  ButtonSize,
  HeaderStandard,
  HelpText,
  HelpTextSeverity,
  IconColor,
  IconName,
  Text,
  TextColor,
  TextField,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import FooterGlass from '../../../../component-library/components-temp/FooterGlass';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { LoginViewSelectors } from '../../Login/LoginView.testIds';
import { WalletRecoverySelectorsIDs } from './WalletRecovery.testIds';

export interface WalletRecoveryEnterPasswordProps {
  password: string;
  error?: string | null;
  isLoading?: boolean;
  isDisabled?: boolean;
  keyboardAppearance?: 'light' | 'dark';
  onChangePassword: (password: string) => void;
  onSubmit: () => void;
  onBack: () => void;
  /** Opens Create Password / MFA forgot-password reset. */
  onForgotPassword: () => void;
}

/**
 * Post-MFA unlock password step (Figma "Enter password").
 * Distinct from {@link WalletRecoveryPassword} (picker → Password verify).
 */
const WalletRecoveryEnterPassword = ({
  password,
  error = null,
  isLoading = false,
  isDisabled = false,
  keyboardAppearance,
  onChangePassword,
  onSubmit,
  onBack,
  onForgotPassword,
}: WalletRecoveryEnterPasswordProps): React.JSX.Element => {
  const tw = useTailwind();
  const insets = useSafeAreaInsets();
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const inputDisabled = isDisabled || isLoading;
  const submitDisabled = inputDisabled || password.length === 0;

  const title = strings('wallet_recovery_mfa.enter_password_title');
  const description = strings('wallet_recovery_mfa.enter_password_description');
  const ctaLabel = strings('login.unlock_button');
  const placeholder = strings('login.password_placeholder');

  useEffect(() => {
    if (!error) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(error);
  }, [error]);

  return (
    <Box
      className="flex-1 bg-default"
      testID={WalletRecoverySelectorsIDs.ENTER_PASSWORD_SCREEN}
    >
      <HeaderStandard
        title=""
        onBack={onBack}
        includesTopInset
        backButtonProps={{
          testID: WalletRecoverySelectorsIDs.ENTER_PASSWORD_BACK,
          isDisabled: isLoading,
        }}
      />

      <KeyboardAwareScrollView
        style={tw.style('flex-1')}
        contentContainerStyle={tw.style('flex-1 px-4')}
        keyboardShouldPersistTaps="handled"
        mode="layout"
        testID={WalletRecoverySelectorsIDs.ENTER_PASSWORD_SCROLL}
      >
        <Box className="flex-1 pt-0">
          <Text variant={TextVariant.HeadingLg} color={TextColor.TextDefault}>
            {title}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="mt-4"
          >
            {description}
          </Text>

          <Box className="mt-4 gap-4">
            <TextField
              placeholder={placeholder}
              onChangeText={onChangePassword}
              value={password}
              isDisabled={inputDisabled}
              isError={!!error}
              endAccessory={
                <ButtonIcon
                  iconName={
                    isPasswordVisible ? IconName.EyeSlash : IconName.Eye
                  }
                  iconProps={{ color: IconColor.IconAlternative }}
                  onPress={() => setIsPasswordVisible((visible) => !visible)}
                  isDisabled={inputDisabled}
                  accessibilityLabel={strings(
                    isPasswordVisible
                      ? 'wallet_recovery_mfa.hide_password'
                      : 'wallet_recovery_mfa.show_password',
                  )}
                  testID={WalletRecoverySelectorsIDs.ENTER_PASSWORD_VISIBILITY}
                />
              }
              inputProps={{
                testID: LoginViewSelectors.PASSWORD_INPUT,
                accessibilityLabel: placeholder,
                returnKeyType: 'done',
                autoCapitalize: 'none',
                secureTextEntry: !isPasswordVisible,
                onSubmitEditing: submitDisabled ? undefined : onSubmit,
                keyboardAppearance,
              }}
            />
            {error ? (
              <HelpText
                severity={HelpTextSeverity.Danger}
                testID={LoginViewSelectors.PASSWORD_ERROR}
                accessibilityLiveRegion="polite"
              >
                {error}
              </HelpText>
            ) : null}
          </Box>

          <Box
            className="mt-auto w-full pt-2"
            style={{ paddingBottom: insets.bottom + 16 }}
          >
            <FooterGlass
              twClassName="px-0 w-full"
              primaryButtonProps={{
                children: ctaLabel,
                onPress: onSubmit,
                isDisabled: submitDisabled,
                isLoading,
                size: ButtonSize.Lg,
                testID: LoginViewSelectors.LOGIN_BUTTON_ID,
              }}
              tertiaryButtonProps={{
                children: strings('login.forgot_password'),
                onPress: onForgotPassword,
                isDisabled: isLoading,
                size: ButtonSize.Lg,
                testID: LoginViewSelectors.RESET_WALLET,
              }}
            />
          </Box>
        </Box>
      </KeyboardAwareScrollView>
    </Box>
  );
};

export default WalletRecoveryEnterPassword;
