import React, { useEffect, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import {
  KeyboardAwareScrollView,
  KeyboardStickyView,
} from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSelector } from 'react-redux';
import {
  BannerAlert,
  BannerAlertSeverity,
  Box,
  BoxFlexDirection,
  HelpText,
  HelpTextSeverity,
  Text,
  TextButton,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import FooterGlass from '../../../../../component-library/components-temp/FooterGlass';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import Engine from '../../../../../core/Engine';
import Logger from '../../../../../util/Logger';
import { useParams } from '../../../../../util/navigation/navUtils';
import { strings } from '../../../../../../locales/i18n';
import { BankWithdrawAddUsAccountTestIds } from './BankWithdrawAddUsAccount.testIds';
import BankWithdrawFormField from './BankWithdrawFormField';
import {
  BANK_WITHDRAW_STATE_SELECTOR,
  BankWithdrawRoutes,
  type BankWithdrawParamList,
  type BankWithdrawRecipientParams,
} from './routes';
import {
  EMPTY_US_BANK_ACCOUNT_FORM,
  getUsBankAccountSaveError,
  toUsBankAccountDetails,
  US_STATE_OPTIONS,
  validateUsBankAccountForm,
  type UsBankAccountField,
  type UsBankAccountForm,
  type UsBankAccountSaveError,
} from './usBankAccountForm';
import { useDepositAccountHolder } from './useDepositAccountHolder';

const NUMBER_INPUT = {
  keyboardType: 'number-pad',
  autoComplete: 'off',
} as const;
const NAME_INPUT = { autoCapitalize: 'words', autoCorrect: false } as const;

const text = (key: string) => strings(`bank_withdraw.add_us_account.${key}`);

const isSameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** The form that saves a US bank account to withdraw to. */
const BankWithdrawAddUsAccount = () => {
  const tw = useTailwind();
  const { bottom } = useSafeAreaInsets();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const navigation =
    useNavigation<NativeStackNavigationProp<BankWithdrawParamList>>();
  const { recipient } = useParams<BankWithdrawRecipientParams>();
  const isOwn = recipient === 'own';
  const suggestedName = useDepositAccountHolder(isOwn);

  const [edits, setEdits] = useState<Partial<UsBankAccountForm>>({});
  const [visited, setVisited] = useState<
    Partial<Record<UsBankAccountField, boolean>>
  >({});
  const [saveError, setSaveError] = useState<UsBankAccountSaveError>();
  const [isSaving, setIsSaving] = useState(false);
  const [footerHeight, setFooterHeight] = useState(0);
  const isMountedRef = useRef(true);
  // `isSaving` alone would let a second press in before the next render.
  const isSavingRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const form: UsBankAccountForm = {
    ...EMPTY_US_BANK_ACCOUNT_FORM,
    holderName: suggestedName ?? '',
    ...edits,
  };
  const errors = validateUsBankAccountForm(form);
  const isNameChanged =
    suggestedName !== undefined && !isSameName(form.holderName, suggestedName);

  const change = (field: UsBankAccountField, value: string) => {
    setEdits((current) => ({ ...current, [field]: value }));
    setSaveError((current) =>
      current?.field && current.field !== field ? current : undefined,
    );
  };

  const fieldProps = (field: UsBankAccountField) => ({
    label: text(`labels.${field}`),
    value: form[field],
    error:
      (visited[field] ? errors[field] : undefined) ??
      (saveError?.field === field ? saveError.message : undefined),
    isDisabled: isSaving,
    onChangeText: (value: string) => change(field, value),
    onBlur: () => setVisited((current) => ({ ...current, [field]: true })),
    testID: BankWithdrawAddUsAccountTestIds.field(field),
  });

  const handleSelectState = () => {
    Keyboard.dismiss();
    navigation.navigate(BANK_WITHDRAW_STATE_SELECTOR, {
      title: text('labels.state'),
      options: US_STATE_OPTIONS,
      selectedValue: form.state,
      onSelect: (value) => change('state', value),
    });
  };

  const handleContinue = async () => {
    if (isSavingRef.current) {
      return;
    }
    isSavingRef.current = true;
    Keyboard.dismiss();
    setSaveError(undefined);
    setIsSaving(true);
    try {
      const { ready, account } =
        await Engine.context.RampsController.addUsBankWithdrawalAccount(
          toUsBankAccountDetails(form, recipient),
        );
      // The account is saved either way, but a user who went back stays there.
      if (!isMountedRef.current) {
        return;
      }
      const steps = navigation.getState().routes.map(({ name }) => name);
      if (ready) {
        // Back to the amount the form was opened from, if any.
        navigation.popTo(BankWithdrawRoutes.AMOUNT, {
          accountId: account.id,
        });
      } else if (
        steps.lastIndexOf(BankWithdrawRoutes.AMOUNT) >
        steps.lastIndexOf(BankWithdrawRoutes.ACCOUNTS)
      ) {
        // Over the amount, which going back to an earlier list would lose.
        navigation.replace(BankWithdrawRoutes.ACCOUNTS, { recipient });
      } else {
        // Back to the list the form was opened from, if any.
        navigation.popTo(BankWithdrawRoutes.ACCOUNTS, { recipient });
      }
    } catch (error) {
      Logger.error(error as Error, {
        tags: { feature: 'bank-withdraw' },
        context: { name: 'BankWithdrawAddUsAccount' },
      });
      setSaveError(getUsBankAccountSaveError(error));
      setIsSaving(false);
      isSavingRef.current = false;
    }
  };

  return (
    <Box className="flex-1 bg-default">
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        title={text(`title.${recipient}`)}
        onBack={navigation.goBack}
        backButtonProps={{
          testID: BankWithdrawAddUsAccountTestIds.BACK_BUTTON,
          accessibilityLabel: strings('navigation.back'),
        }}
        includesTopInset
      />
      <KeyboardAwareScrollView
        contentContainerStyle={tw.style('flex-grow px-4 pt-2 pb-6 gap-4')}
        keyboardShouldPersistTaps="handled"
        // Keeps the focused field above the footer, which rides the keyboard.
        bottomOffset={footerHeight}
      >
        {isOwn ? null : (
          <BannerAlert
            severity={BannerAlertSeverity.Warning}
            description={text('trust_warning')}
          />
        )}
        <BankWithdrawFormField
          {...fieldProps('holderName')}
          label={text(isOwn ? 'labels.holderName' : 'labels.recipientName')}
          placeholder={text(
            isOwn ? 'placeholders.holderName' : 'placeholders.recipientName',
          )}
          inputProps={NAME_INPUT}
        >
          {isNameChanged && visited.holderName ? (
            <>
              {errors.holderName ? null : (
                <HelpText severity={HelpTextSeverity.Warning}>
                  {text('name_mismatch')}
                </HelpText>
              )}
              <Box flexDirection={BoxFlexDirection.Row} gap={1}>
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                >
                  {text('suggested')}
                </Text>
                <TextButton
                  variant={TextVariant.BodySm}
                  onPress={() => change('holderName', suggestedName)}
                  disabled={isSaving}
                  accessibilityState={{ disabled: isSaving }}
                  testID={BankWithdrawAddUsAccountTestIds.SUGGESTED_NAME}
                >
                  {suggestedName}
                </TextButton>
              </Box>
            </>
          ) : null}
        </BankWithdrawFormField>
        <BankWithdrawFormField
          {...fieldProps('street')}
          placeholder={text('placeholders.street')}
          inputProps={NAME_INPUT}
        />
        <BankWithdrawFormField
          {...fieldProps('city')}
          inputProps={NAME_INPUT}
        />
        <BankWithdrawFormField
          {...fieldProps('state')}
          value={
            US_STATE_OPTIONS.find(({ value }) => value === form.state)?.name ??
            ''
          }
          placeholder={text('placeholders.state')}
          onPress={handleSelectState}
        />
        <BankWithdrawFormField
          {...fieldProps('postalCode')}
          placeholder={text('placeholders.postalCode')}
          inputProps={NUMBER_INPUT}
        />
        <BankWithdrawFormField
          {...fieldProps('routingNumber')}
          placeholder={text('placeholders.routingNumber')}
          inputProps={NUMBER_INPUT}
        />
        <BankWithdrawFormField
          {...fieldProps('accountNumber')}
          placeholder={text('placeholders.accountNumber')}
          inputProps={NUMBER_INPUT}
        />
        <BankWithdrawFormField
          {...fieldProps('bankName')}
          placeholder={text('placeholders.bankName')}
          inputProps={NAME_INPUT}
        />
        <BankWithdrawFormField
          {...fieldProps('nickname')}
          placeholder={text(
            isOwn ? 'placeholders.nickname' : 'placeholders.recipientNickname',
          )}
        />
      </KeyboardAwareScrollView>
      <KeyboardStickyView
        // The home indicator inset is not needed above the keyboard.
        offset={{ closed: 0, opened: bottom }}
        onLayout={({ nativeEvent }) =>
          setFooterHeight(nativeEvent.layout.height)
        }
        style={[
          tw.style('bg-default pt-4 gap-2'),
          { paddingBottom: bottom + 8 },
        ]}
      >
        {saveError && !saveError.field ? (
          <HelpText
            severity={HelpTextSeverity.Danger}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            className="px-4"
          >
            {saveError.message}
          </HelpText>
        ) : null}
        <FooterGlass
          primaryButtonProps={{
            children: text('continue'),
            onPress: () => {
              void handleContinue();
            },
            isDisabled: Object.keys(errors).length > 0,
            isLoading: isSaving,
            loadingText: text('saving'),
            testID: BankWithdrawAddUsAccountTestIds.CONTINUE_BUTTON,
          }}
        />
      </KeyboardStickyView>
    </Box>
  );
};

export default BankWithdrawAddUsAccount;
