import React, { useEffect } from 'react';
import { View, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import {
  ContentVariant,
  Icon,
  IconColor,
  IconName,
  IconSize,
  ListItem,
  Text,
  TextColor,
  TextVariant,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import { isMfaDevBuild, useMfa } from '../../../../util/identity/mfa';
import { selectSeedlessOnboardingLoginFlow } from '../../../../selectors/seedlessOnboardingController';
import { selectMfaUiKitMethods } from '../../../../selectors/featureFlagController/mfaUiKit';
import { mobileMfaControllerAdapter } from '../../../../util/identity/mfa/bindings';
import type {
  MfaMethod,
  MfaReason,
} from '../../../../util/identity/mfa/engine/types';
import { getActiveCredentials, getActivePasskeys } from '../credentials';
import { getMethodLabel } from '../labels';
import { MfaSettingsSelectorsIDs } from '../Mfa.testIds';
import MfaQaPresets from './MfaQaPresets';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

const ROW_TEST_IDS: Record<MfaMethod, string> = {
  passkey: MfaSettingsSelectorsIDs.PASSKEY_ROW,
  email_otp: MfaSettingsSelectorsIDs.EMAIL_ROW,
  totp: MfaSettingsSelectorsIDs.TOTP_ROW,
};

const ADD_OPERATIONS: Record<MfaMethod, MfaReason['operation']> = {
  passkey: 'settings.addPasskey',
  email_otp: 'settings.addEmail',
  totp: 'settings.addAuthenticatorApp',
};

const ADD_SUCCESS_MESSAGE_KEYS: Record<MfaMethod, string> = {
  passkey: 'mfa.settings.passkey_added',
  email_otp: 'mfa.settings.email_verified',
  totp: 'mfa.settings.totp_added',
};

/**
 * The profile's verification methods: "Add" sets one up, the chevron opens
 * one that is set up. Passkeys open their list, where more can be added.
 * Email is hidden for social login users: their login email is not a real
 * second factor.
 */
const MfaSettings = () => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const tw = useTailwind();
  const navigation = useNavigation();
  const { credentials, enroll } = useMfa();
  const isSocialLogin = useSelector(selectSeedlessOnboardingLoginFlow);
  const methods = useSelector(selectMfaUiKitMethods);
  const passkeyCount = getActivePasskeys(credentials).length;
  const activeTypes = new Set(
    getActiveCredentials(credentials).map(({ type }) => type),
  );

  useEffect(() => {
    mobileMfaControllerAdapter
      .refreshEnrolledCredentials()
      .catch(() => undefined);
  }, []);

  const add = (method: MfaMethod) => {
    enroll({
      method,
      reason: { operation: ADD_OPERATIONS[method] },
    })
      .then(() => {
        toast({
          severity: ToastSeverity.Success,
          title: strings(ADD_SUCCESS_MESSAGE_KEYS[method]),
          showCloseButton: false,
        });
      })
      .catch(() => undefined);
  };

  const rows: {
    method: MfaMethod;
    label: string;
    isSetUp: boolean;
    summary?: string;
  }[] = [
    {
      method: 'passkey',
      label: strings('mfa.settings.passkeys'),
      isSetUp: passkeyCount > 0,
      summary: strings('mfa.settings.passkey_count', { count: passkeyCount }),
    },
    {
      method: 'email_otp',
      label: getMethodLabel('email_otp'),
      isSetUp: activeTypes.has('email_otp'),
    },
    {
      method: 'totp',
      label: getMethodLabel('totp'),
      isSetUp: activeTypes.has('totp'),
      summary: strings('mfa.settings.on'),
    },
  ];
  const visibleRows = rows.filter(
    ({ method, isSetUp }) =>
      !(isSocialLogin && method === 'email_otp') &&
      (isSetUp || methods.includes(method)),
  );

  const open = (method: MfaMethod, isSetUp: boolean) => {
    if (!isSetUp) {
      add(method);
    } else if (method === 'passkey') {
      navigation.navigate(Routes.MFA.PASSKEYS);
    } else {
      navigation.navigate(Routes.MFA.METHOD_DETAILS, { method, index: 0 });
    }
  };

  return (
    <View
      style={tw.style('flex-1 bg-default')}
      testID={MfaSettingsSelectorsIDs.CONTAINER}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        onBack={() => navigation.goBack()}
        includesTopInset
      />
      <ScrollView contentContainerStyle={{ paddingBottom: bottomInset + 16 }}>
        <Text variant={TextVariant.HeadingLg} className="px-4 pb-2">
          {strings('mfa.settings.title')}
        </Text>
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          className="px-4 pb-2"
        >
          {strings(
            isSocialLogin
              ? 'mfa.settings.notice_social_login'
              : 'mfa.settings.notice',
          )}
        </Text>
        {visibleRows.map(({ method, label, isSetUp, summary }) => (
          <ListItem
            key={method}
            isInteractive
            variant={ContentVariant.OneLine}
            title={label}
            value={isSetUp ? summary : strings('mfa.settings.add')}
            valueProps={{ color: TextColor.TextAlternative }}
            endAccessory={
              <Icon
                name={IconName.ArrowRight}
                size={IconSize.Sm}
                color={IconColor.IconAlternative}
              />
            }
            accessoryGap={2}
            onPress={() => open(method, isSetUp)}
            testID={ROW_TEST_IDS[method]}
          />
        ))}
        {isMfaDevBuild() ? <MfaQaPresets /> : null}
      </ScrollView>
    </View>
  );
};

export default MfaSettings;
