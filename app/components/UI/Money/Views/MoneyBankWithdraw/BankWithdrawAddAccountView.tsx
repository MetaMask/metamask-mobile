/* eslint-disable react-native/no-inline-styles */
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BannerAlert,
  BannerAlertSeverity,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  Checkbox,
  FilterButton,
  FontWeight,
  HelpText,
  HelpTextSeverity,
  SegmentedControl,
  Spinner,
  Text,
  TextColor,
  TextField,
  TextVariant,
} from '@metamask/design-system-react-native';
import BankWithdrawHeader from './BankWithdrawHeader';
import { BankLogoSm } from './BankLogo';
import {
  bankWithdrawActions,
  MOCK_HOLDER_NAME,
  SHOW_BRAZIL,
  type MockBankAccount,
  type PixKeyType,
  type WithdrawMarket,
  THIRD_PARTY_WARNING,
} from './mockBankWithdraw';
import {
  BANK_WITHDRAW_SCREENS,
  type BankWithdrawStackParamList,
} from './routes';

type Nav = NativeStackNavigationProp<BankWithdrawStackParamList>;
type Route = RouteProp<BankWithdrawStackParamList, 'BankWithdrawAddAccount'>;

const PIX_KEY_TYPES: {
  value: PixKeyType;
  label: string;
  placeholder: string;
}[] = [
  { value: 'cpf', label: 'CPF', placeholder: '000.000.000-00' },
  { value: 'cnpj', label: 'CNPJ', placeholder: '00.000.000/0000-00' },
  { value: 'email', label: 'Email', placeholder: 'name@email.com' },
  { value: 'phone', label: 'Phone', placeholder: '+55 11 90000-0000' },
  {
    value: 'random',
    label: 'Random key',
    placeholder: 'Paste your random key',
  },
];

/** Fake "lookup" that resolves 700ms after the user stops typing. */
function useMockLookup(input: string): 'idle' | 'loading' | 'done' {
  const [status, setStatus] = useState<'idle' | 'loading' | 'done'>('idle');
  useEffect(() => {
    if (!input.trim()) {
      setStatus('idle');
      return undefined;
    }
    setStatus('loading');
    const t = setTimeout(() => setStatus('done'), 700);
    return () => clearTimeout(t);
  }, [input]);
  return status;
}

const FieldLabel = ({ children }: { children: string }) => (
  <Text
    variant={TextVariant.BodyMd}
    fontWeight={FontWeight.Medium}
    className="mb-2"
  >
    {children}
  </Text>
);

const InfoCard = ({ rows }: { rows: { label: string; value: string }[] }) => (
  <Box className="gap-2 rounded-xl bg-muted p-4">
    {rows.map((row) => (
      <Box
        key={row.label}
        flexDirection={BoxFlexDirection.Row}
        justifyContent={BoxJustifyContent.Between}
        className="gap-4"
      >
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {row.label}
        </Text>
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          className="shrink text-right"
        >
          {row.value}
        </Text>
      </Box>
    ))}
  </Box>
);

type RoutingLookup = 'idle' | 'loading' | 'done' | 'invalid';

/** Mock routing lookup: re-runs on every change; obviously bad numbers fail. */
function useRoutingLookup(input: string): RoutingLookup {
  const [status, setStatus] = useState<RoutingLookup>('idle');
  useEffect(() => {
    const digits = input.trim();
    if (!digits) {
      setStatus('idle');
      return undefined;
    }
    setStatus('loading');
    const t = setTimeout(() => {
      const isInvalid = !/^\d{9}$/.test(digits) || /^0+$/.test(digits);
      setStatus(isInvalid ? 'invalid' : 'done');
    }, 700);
    return () => clearTimeout(t);
  }, [input]);
  return status;
}

const LookupStatus = ({
  status,
  loadingLabel,
}: {
  status: RoutingLookup;
  loadingLabel: string;
}) =>
  status === 'loading' ? (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className="mt-2 gap-2"
    >
      <Spinner />
      <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
        {loadingLabel}
      </Text>
    </Box>
  ) : null;

const BankWithdrawAddAccountView = () => {
  const navigation = useNavigation<Nav>();
  const { params } = useRoute<Route>();
  const insets = useSafeAreaInsets();

  const [market, setMarket] = useState<WithdrawMarket>(
    SHOW_BRAZIL ? (params?.market ?? 'US') : 'US',
  );
  // US
  const [routing, setRouting] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  // BR
  const [pixType, setPixType] = useState<PixKeyType>('cpf');
  const [pixKey, setPixKey] = useState('');
  // Shared
  const [isMine, setIsMine] = useState(false);
  const isOther = params?.owner === 'other';
  // Own account: prefilled from KYC, editable. Someone else: empty, required.
  const [holderName, setHolderName] = useState(isOther ? '' : MOCK_HOLDER_NAME);
  const [holderAddress, setHolderAddress] = useState('');
  // Own account name check: empty blocks Continue; a mismatch only warns.
  const [isNameFocused, setIsNameFocused] = useState(false);
  const [isNameTouched, setIsNameTouched] = useState(false);
  const isNameEmpty = holderName.trim().length === 0;
  const isNameChanged = holderName !== MOCK_HOLDER_NAME;
  const isNameMismatch =
    !isNameEmpty &&
    holderName.trim().toLowerCase() !== MOCK_HOLDER_NAME.toLowerCase();
  // Empty shows right away; a mismatch waits for blur.
  const showNameEmptyError = !isOther && isNameEmpty;
  const showNameMismatch = !isOther && isNameMismatch && isNameTouched;
  const showNameHelper =
    !isOther &&
    !showNameEmptyError &&
    !showNameMismatch &&
    (isNameFocused || isNameChanged);
  const canContinue = isOther
    ? holderName.trim().length > 0 && holderAddress.trim().length > 0
    : !isNameEmpty;
  const [nickname, setNickname] = useState('');

  const routingLookup = useRoutingLookup(market === 'US' ? routing : '');
  const pixLookup = useMockLookup(market === 'BR' ? pixKey : '');

  const pixMeta = PIX_KEY_TYPES.find((t) => t.value === pixType);

  const handleContinue = () => {
    const isUS = market === 'US';
    const digits = accountNumber.replace(/\D/g, '');
    const last4 = (digits || '7390').slice(-4).padStart(4, '0');
    const pixTail = pixKey.trim().slice(-4) || '1234';
    const account: MockBankAccount = isUS
      ? {
          id: `acct-${Date.now()}`,
          nickname:
            nickname.trim() ||
            (isOther ? holderName.trim() : 'Bank of America checking'),
          bankName: 'Bank of America',
          market: 'US',
          currency: 'USD',
          rail: 'ACH',
          mask: `••••\u00A0${last4}`,
          holderName: holderName.trim() || MOCK_HOLDER_NAME,
          isOwn: !isOther,
          holderAddress: isOther ? holderAddress.trim() : undefined,
        }
      : {
          id: `acct-${Date.now()}`,
          nickname: nickname.trim() || 'Itaú',
          bankName: 'Itaú Unibanco S.A.',
          market: 'BR',
          currency: 'BRL',
          rail: 'Pix',
          mask: `${pixMeta?.label ?? 'Pix'} ••••${pixTail}`,
          holderName: MOCK_HOLDER_NAME,
          pixKeyType: pixType,
        };
    bankWithdrawActions.addAccount(account);
    // No saved accounts: this form opened first, so swap it for the amount
    // page and back from there returns to Move funds, not the filled form.
    if (navigation.getState().index === 0) {
      navigation.replace(BANK_WITHDRAW_SCREENS.AMOUNT);
    } else {
      navigation.navigate(BANK_WITHDRAW_SCREENS.AMOUNT);
    }
  };

  return (
    <Box className="flex-1 bg-default">
      <BankWithdrawHeader
        title={isOther ? "Add someone else's account" : 'Add bank account'}
        onBack={() => navigation.goBack()}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 24 }}
        >
          <Box className="gap-6 px-4 pt-2">
            {isOther ? (
              <BannerAlert
                severity={BannerAlertSeverity.Warning}
                description={THIRD_PARTY_WARNING}
              />
            ) : null}
            {SHOW_BRAZIL ? (
              <Box>
                <FieldLabel>Country</FieldLabel>
                <SegmentedControl
                  value={market}
                  onChange={(v) => setMarket(v as WithdrawMarket)}
                  isFullWidth
                >
                  <FilterButton value="US">United States · USD</FilterButton>
                  <FilterButton value="BR">Brazil · BRL</FilterButton>
                </SegmentedControl>
              </Box>
            ) : null}

            {market === 'US' ? (
              <>
                <Box>
                  <FieldLabel>
                    {isOther ? "Recipient's full name" : 'Account holder name'}
                  </FieldLabel>
                  <TextField
                    value={holderName}
                    onChangeText={(text) => {
                      setHolderName(text);
                      if (text.trim().length === 0) setIsNameTouched(true);
                    }}
                    onFocus={() => setIsNameFocused(true)}
                    onBlur={() => {
                      setIsNameFocused(false);
                      setIsNameTouched(true);
                    }}
                    placeholder={
                      isOther ? 'As shown on their bank account' : 'Full name'
                    }
                    inputProps={{
                      autoCapitalize: 'words',
                      autoComplete: 'name',
                    }}
                    testID="bank-withdraw-holder-name"
                  />
                  {showNameHelper ? (
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                      className="mt-2"
                    >
                      Must match the name on your account
                    </Text>
                  ) : null}
                  {showNameEmptyError ? (
                    <HelpText
                      severity={HelpTextSeverity.Danger}
                      className="mt-2"
                      accessibilityRole="alert"
                      accessibilityLiveRegion="polite"
                      testID="bank-withdraw-holder-name-error"
                    >
                      Enter your full name
                    </HelpText>
                  ) : null}
                  {showNameMismatch ? (
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.WarningDefault}
                      className="mt-2"
                      testID="bank-withdraw-holder-name-warning"
                    >
                      Should match the name on your account.
                    </Text>
                  ) : null}
                  {showNameEmptyError || showNameMismatch ? (
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                      className="mt-1"
                      testID="bank-withdraw-holder-name-suggested"
                    >
                      {'Suggested: '}
                      <Text
                        variant={TextVariant.BodySm}
                        color={TextColor.PrimaryDefault}
                        onPress={() => setHolderName(MOCK_HOLDER_NAME)}
                        testID="bank-withdraw-holder-name-use-suggested"
                      >
                        {MOCK_HOLDER_NAME}
                      </Text>
                    </Text>
                  ) : null}
                </Box>
                {isOther ? (
                  <Box>
                    <FieldLabel>{"Recipient's address"}</FieldLabel>
                    <TextField
                      value={holderAddress}
                      onChangeText={setHolderAddress}
                      placeholder="Street, city, state, ZIP"
                      inputProps={{ autoComplete: 'street-address' }}
                      testID="bank-withdraw-holder-address"
                    />
                  </Box>
                ) : null}
                <Box>
                  <FieldLabel>Routing number</FieldLabel>
                  <TextField
                    value={routing}
                    onChangeText={setRouting}
                    placeholder="9 digits"
                    inputProps={{ keyboardType: 'number-pad', maxLength: 9 }}
                    testID="bank-withdraw-routing"
                  />
                  <LookupStatus
                    status={routingLookup}
                    loadingLabel="Finding your bank…"
                  />
                  {routingLookup === 'done' ? (
                    <Box
                      flexDirection={BoxFlexDirection.Row}
                      alignItems={BoxAlignItems.Center}
                      className="mt-2 gap-2"
                    >
                      <BankLogoSm bankName="Bank of America" />
                      <Text
                        variant={TextVariant.BodySm}
                        color={TextColor.TextAlternative}
                      >
                        Bank of America, N.A.
                      </Text>
                    </Box>
                  ) : null}
                  {routingLookup === 'invalid' ? (
                    <HelpText
                      severity={HelpTextSeverity.Danger}
                      className="mt-2"
                      accessibilityRole="alert"
                      accessibilityLiveRegion="polite"
                      testID="bank-withdraw-routing-error"
                    >
                      We couldn't find this bank
                    </HelpText>
                  ) : null}
                </Box>
                <Box>
                  <FieldLabel>Account number</FieldLabel>
                  <TextField
                    value={accountNumber}
                    onChangeText={setAccountNumber}
                    placeholder="4–17 characters"
                    inputProps={{ keyboardType: 'number-pad', maxLength: 17 }}
                    testID="bank-withdraw-account-number"
                  />
                </Box>
              </>
            ) : (
              <>
                <Box>
                  <FieldLabel>Pix key type</FieldLabel>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {PIX_KEY_TYPES.map((t) => (
                      <FilterButton
                        key={t.value}
                        value={t.value}
                        isSelected={pixType === t.value}
                        onPress={() => setPixType(t.value)}
                      >
                        {t.label}
                      </FilterButton>
                    ))}
                  </ScrollView>
                </Box>
                <Box>
                  <FieldLabel>Pix key</FieldLabel>
                  <TextField
                    value={pixKey}
                    onChangeText={setPixKey}
                    placeholder={pixMeta?.placeholder}
                    inputProps={{
                      autoCapitalize: 'none',
                      keyboardType:
                        pixType === 'email'
                          ? 'email-address'
                          : pixType === 'random'
                            ? 'default'
                            : 'phone-pad',
                    }}
                    testID="bank-withdraw-pix-key"
                  />
                  <LookupStatus
                    status={pixLookup}
                    loadingLabel="Looking up Pix key…"
                  />
                </Box>
                {pixLookup === 'done' ? (
                  <InfoCard
                    rows={[
                      { label: 'Account holder', value: MOCK_HOLDER_NAME },
                      { label: 'Bank', value: 'Itaú Unibanco S.A.' },
                    ]}
                  />
                ) : null}
              </>
            )}

            {market === 'BR' ? (
              <Checkbox
                isSelected={isMine}
                onChange={setIsMine}
                label="This is my account, in my name"
                testID="bank-withdraw-is-mine"
              />
            ) : null}

            <Box>
              <FieldLabel>Nickname (optional)</FieldLabel>
              <TextField
                value={nickname}
                onChangeText={setNickname}
                placeholder={
                  isOther
                    ? 'e.g. Mom\u2019s account'
                    : market === 'US'
                      ? 'e.g. BofA checking'
                      : 'e.g. Itaú'
                }
                testID="bank-withdraw-nickname"
              />
            </Box>
          </Box>
        </ScrollView>
        <Box className="px-4 pt-2" style={{ paddingBottom: insets.bottom + 8 }}>
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={handleContinue}
            isDisabled={!canContinue}
            testID="bank-withdraw-add-continue"
          >
            Continue
          </Button>
        </Box>
      </KeyboardAvoidingView>
    </Box>
  );
};

export default BankWithdrawAddAccountView;
