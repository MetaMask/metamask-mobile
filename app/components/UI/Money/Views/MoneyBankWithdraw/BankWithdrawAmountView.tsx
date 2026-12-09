/* eslint-disable react-native/no-inline-styles */
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  Pressable,
  TouchableOpacity,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BottomSheet,
  BottomSheetHeader,
  type BottomSheetRef,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { DepositKeyboard } from '../../../../Views/confirmations/components/deposit-keyboard';
import { AlertMessage } from '../../../../Views/confirmations/components/alerts/alert-message';
import InfoRow from '../../../../Views/confirmations/components/UI/info-row';
import {
  InfoRowSkeleton,
  InfoRowVariant,
} from '../../../../Views/confirmations/components/UI/info-row/info-row';
import { getFontSizeForInputLength } from '../../../../../component-library/components-temp/AnimatedAmountDisplay';
import { useTheme } from '../../../../../util/theme';
import BankWithdrawHeader from './BankWithdrawHeader';
import { EST_RECEIVE_LABEL } from './estimateCopy';
import { AccountRow } from './BankWithdrawAccountsView';
import {
  ProcessingFeeLabel,
  ProcessingFeeSheet,
} from './BankWithdrawProcessingFee';
import {
  accountSubtitle,
  arrivalEstimate,
  bankWithdrawActions,
  buildQuote,
  CURRENCY_SYMBOL,
  formatLocal,
  formatMusd,
  MOCK_AVAILABLE_MUSD,
  MOCK_BASE_RATE,
  MOCK_MINIMUM,
  MOCK_REMAINING_LIMIT,
  maskA11yLabel,
  useBankWithdrawState,
} from './mockBankWithdraw';
import {
  BANK_WITHDRAW_SCREENS,
  type BankWithdrawStackParamList,
} from './routes';

type Nav = NativeStackNavigationProp<BankWithdrawStackParamList>;
type EntryUnit = 'local' | 'musd';

/**
 * Same stages as MetaMask Pay (useCustomAmountStage: AmountInput, Loading,
 * ShowTotals). custom-amount-info swaps keypad and review rows with a plain
 * conditional render, no animation, so this does the same.
 */
type Stage = 'input' | 'loading' | 'review';

/** Same as MetaMask Pay's DEFAULT_REFRESH_INTERVAL (30s). */
const QUOTE_REFRESH_INTERVAL_MS = 30 * 1000;
/** Mock quote fetch while the skeleton rows show. */
const MOCK_QUOTE_DELAY_MS = 800;

// Same rows as the MetaMask Pay review (bridge-fee-row, total-row):
// confirmations InfoRow, Small variant; values in default text color.
const Row = ({
  label,
  value,
  accessibilityLabel,
  labelChildren,
  children,
}: {
  label?: string;
  labelChildren?: React.ReactNode;
  value?: string;
  accessibilityLabel?: string;
  children?: React.ReactNode;
}) => (
  <InfoRow
    label={label}
    labelChildren={labelChildren}
    rowVariant={InfoRowVariant.Small}
  >
    {children ?? (
      <Text
        variant={TextVariant.BodyMd}
        color={TextColor.TextDefault}
        accessibilityLabel={accessibilityLabel}
      >
        {value}
      </Text>
    )}
  </InfoRow>
);

// Same as PaidByLabel in confirmations bridge-fee-row.
const PaidByMetaMask = () => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    alignItems={BoxAlignItems.Center}
    className="gap-1"
  >
    <Icon
      name={IconName.CheckBold}
      size={IconSize.Sm}
      color={IconColor.SuccessDefault}
    />
    <Text variant={TextVariant.BodyMd} color={TextColor.SuccessDefault}>
      Paid by MetaMask
    </Text>
  </Box>
);

/** Small random walk so the BRL rate reads as "live" (mock). */
function useLiveRate(base: number, isLive: boolean): number {
  const [rate, setRate] = useState(base);
  useEffect(() => {
    setRate(base);
    if (!isLive) return undefined;
    const t = setInterval(() => {
      setRate(base * (1 + (Math.random() - 0.5) * 0.002));
    }, 4000);
    return () => clearInterval(t);
  }, [base, isLive]);
  return rate;
}

const BankWithdrawAmountView = () => {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const {
    selectedAccount,
    savedAccounts,
    musdAmount: reviewMusd,
  } = useBankWithdrawState();
  // Change account from the To row: bottom sheet (like Pay with), not a push.
  const pickerRef = useRef<BottomSheetRef>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const isOtherPath = selectedAccount?.isOwn === false;
  const pickerAccounts = savedAccounts.filter(
    (a) => (a.isOwn ?? true) === !isOtherPath,
  );
  const closePicker = (then?: () => void) =>
    pickerRef.current?.onCloseBottomSheet(then);
  const currency = selectedAccount?.currency ?? 'USD';
  const isUsd = currency === 'USD';

  const rate = useLiveRate(MOCK_BASE_RATE[currency], !isUsd);
  const [unit, setUnit] = useState<EntryUnit>('local');
  const [value, setValue] = useState('');

  const typed = Number(value || '0') || 0;
  const musdAmount = unit === 'musd' ? typed : typed / rate;
  const localAmount = unit === 'local' ? typed : typed * rate;

  const belowMin = typed > 0 && localAmount < MOCK_MINIMUM[currency];
  const overBalance = musdAmount > MOCK_AVAILABLE_MUSD + 0.000001;
  const overLimit = localAmount > MOCK_REMAINING_LIMIT[currency];

  let errorText: string | undefined;
  if (overBalance) errorText = 'More than your available balance';
  else if (overLimit) errorText = 'Over your remaining limit';
  else if (belowMin)
    errorText = `${formatLocal(currency, localAmount)} is below the ${formatLocal(currency, MOCK_MINIMUM[currency])} minimum`;

  // Only surface the limit when it, not the balance, is what caps the amount.
  const availableLocal = MOCK_AVAILABLE_MUSD * rate;
  const showLimit = MOCK_REMAINING_LIMIT[currency] < availableLocal;

  const visibleError = errorText && typed > 0 ? errorText : undefined;
  useEffect(() => {
    if (visibleError) AccessibilityInfo.announceForAccessibility(visibleError);
  }, [visibleError]);

  const handlePercentage = useCallback(
    (pct: number) => {
      const musd = (MOCK_AVAILABLE_MUSD * pct) / 100;
      const next = unit === 'musd' ? musd : musd * rate;
      setValue((Math.floor(next * 100) / 100).toFixed(2));
    },
    [unit, rate],
  );

  const handleToggleUnit = useCallback(() => {
    // Keep the same underlying amount when switching what the user types in.
    const next = unit === 'local' ? musdAmount : localAmount;
    setUnit(unit === 'local' ? 'musd' : 'local');
    setValue(typed > 0 ? (Math.round(next * 100) / 100).toString() : '');
  }, [unit, musdAmount, localAmount, typed]);

  // MetaMask Pay pattern: Continue keeps you on this screen. Keypad goes,
  // skeleton rows show while the quote loads, then the review rows + Submit.
  const [stage, setStage] = useState<Stage>('input');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFeeInfoOpen, setIsFeeInfoOpen] = useState(false);
  const [quoteVersion, setQuoteVersion] = useState(0);
  const quoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isInput = stage === 'input';

  const showAmountInput = useCallback(() => {
    if (quoteTimer.current) clearTimeout(quoteTimer.current);
    setStage('input');
  }, []);

  useEffect(
    () => () => {
      if (quoteTimer.current) clearTimeout(quoteTimer.current);
    },
    [],
  );

  const handleContinue = useCallback(() => {
    bankWithdrawActions.setAmount(musdAmount > 0 ? musdAmount : 100);
    setQuoteVersion(0);
    setStage('loading');
    quoteTimer.current = setTimeout(
      () => setStage('review'),
      MOCK_QUOTE_DELAY_MS,
    );
  }, [musdAmount]);

  // Same as useMMPayNavigation: on review, back (header, swipe, Android)
  // returns to the amount keypad instead of leaving the screen.
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: isInput });
    if (isInput) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!isSubmitting) showAmountInput();
      return true;
    });
    return () => sub.remove();
  }, [isInput, isSubmitting, navigation, showAmountInput]);

  // Mock: each refresh nudges the rate a little.
  const quote = useMemo(() => {
    const drift = quoteVersion > 0 ? 1 + ((quoteVersion % 3) - 1) * 0.0012 : 1;
    return buildQuote(currency, reviewMusd, MOCK_BASE_RATE[currency] * drift);
  }, [currency, reviewMusd, quoteVersion]);

  // Like MetaMask Pay: re-quote silently in the background, no UI.
  useEffect(() => {
    if (stage !== 'review') return undefined;
    const t = setInterval(
      () => setQuoteVersion((v) => v + 1),
      QUOTE_REFRESH_INTERVAL_MS,
    );
    return () => clearInterval(t);
  }, [stage]);

  const handleSubmit = useCallback(() => {
    setIsSubmitting(true);
    // Mock the single batched signature (unwrap vmUSD + send to MoonPay).
    setTimeout(() => {
      const withdrawal = bankWithdrawActions.submit(quote);
      setIsSubmitting(false);
      navigation.navigate(BANK_WITHDRAW_SCREENS.SUBMITTED, {
        withdrawalId: withdrawal?.id ?? '',
      });
    }, 1400);
  }, [navigation, quote]);

  const display = useMemo(() => {
    const text = value || '0';
    return unit === 'local' ? `${CURRENCY_SYMBOL[currency]}${text}` : text;
  }, [unit, value, currency]);
  const fontSize = getFontSizeForInputLength(display.length + 2);

  const secondary =
    unit === 'local'
      ? `≈ ${formatMusd(musdAmount)}`
      : `≈ ${formatLocal(currency, localAmount)}`;

  return (
    <Box className="flex-1 bg-default">
      <BankWithdrawHeader
        title="Withdraw"
        onBack={() => {
          if (isInput) navigation.goBack();
          else if (!isSubmitting) showAmountInput();
        }}
      />

      {/* Same structure as MetaMask Pay's custom-amount-info: a flex:1
          container; inputContainer (flex:1, centered) holds the amount, with
          the caption hung absolutely under it (amountCaption) so it never
          moves the amount; bottomBlock below. The keypad block stays mounted
          (invisible) on review so the bottom height, and so the centered
          amount, never changes; review rows + Submit sit over it. */}
      <Box className="flex-1">
        <Box className="flex-1 items-center justify-center px-4">
          <Box className="items-center self-stretch">
            {/* Like CustomAmount onPress in MetaMask Pay: tap the amount on review
            to go back to the keypad. */}
            <Pressable
              disabled={isInput || isSubmitting}
              onPress={showAmountInput}
              accessibilityRole={isInput ? undefined : 'button'}
              accessibilityHint={isInput ? undefined : 'Edit amount'}
              testID="bank-withdraw-amount-press"
            >
              <Box
                flexDirection={BoxFlexDirection.Row}
                alignItems={BoxAlignItems.End}
                className="gap-2"
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={{
                    fontSize,
                    lineHeight: fontSize * 1.1,
                    textAlign: 'center',
                    color:
                      errorText && typed > 0
                        ? colors.error.default
                        : typed > 0
                          ? colors.text.default
                          : colors.text.muted,
                  }}
                  testID="bank-withdraw-amount"
                >
                  {display}
                </Text>
                {unit === 'musd' ? (
                  <Text
                    variant={TextVariant.HeadingMd}
                    color={TextColor.TextAlternative}
                    style={{ marginBottom: fontSize * 0.14 }}
                  >
                    mUSD
                  </Text>
                ) : null}
              </Box>
            </Pressable>
            <Box
              style={{
                position: 'absolute',
                top: '100%',
                left: 0,
                right: 0,
                // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- custom-amount-info.styles amountCaption marginTop
                marginTop: 14,
                alignItems: 'center',
              }}
            >
              {/* Same as custom-amount-info's amountCaption: an error replaces
                  the whole caption, the "≈" line and the available line
                  (hasAlert ? AlertMessage : PayTokenAmount + children). The
                  caption is absolutely positioned, so the amount doesn't move. */}
              {visibleError ? (
                <AlertMessage alertMessage={visibleError} />
              ) : (
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  className="gap-1"
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                  >
                    {secondary}
                  </Text>
                  {/* Hidden, not removed, on review so the ≈ line doesn't shift. */}
                  <Box
                    style={{ opacity: isInput ? 1 : 0 }}
                    pointerEvents={isInput ? 'auto' : 'none'}
                    accessibilityElementsHidden={!isInput}
                    importantForAccessibility={
                      isInput ? 'auto' : 'no-hide-descendants'
                    }
                  >
                    <ButtonIcon
                      iconName={IconName.SwapVertical}
                      size={ButtonIconSize.Sm}
                      onPress={handleToggleUnit}
                      accessibilityLabel={`Enter in ${unit === 'local' ? 'mUSD' : currency}`}
                      testID="bank-withdraw-toggle-unit"
                    />
                  </Box>
                </Box>
              )}

              {visibleError ? null : (
                <Box
                  className="items-center"
                  style={{ opacity: isInput ? 1 : 0 }}
                  accessibilityElementsHidden={!isInput}
                  importantForAccessibility={
                    isInput ? 'auto' : 'no-hide-descendants'
                  }
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                    className="mt-3 text-center"
                  >
                    {`${formatMusd(MOCK_AVAILABLE_MUSD)} available`}
                  </Text>
                  {showLimit ? (
                    <Text
                      variant={TextVariant.BodySm}
                      color={TextColor.TextAlternative}
                      className="mt-1 text-center"
                    >
                      {`${formatLocal(currency, MOCK_REMAINING_LIMIT[currency])} left this month`}
                    </Text>
                  ) : null}
                </Box>
              )}
            </Box>
          </Box>
        </Box>
        <Box
          className="px-4"
          style={{
            paddingBottom: insets.bottom,
            opacity: isInput ? 1 : 0,
          }}
          pointerEvents={isInput ? 'auto' : 'none'}
          accessibilityElementsHidden={!isInput}
          importantForAccessibility={isInput ? 'auto' : 'no-hide-descendants'}
        >
          <Box className="gap-4">
            {selectedAccount ? (
              // Same layout as the confirmations "Pay with" row (PayWithRowLayout in
              // confirmations/components/rows/pay-with-row), labelled "To". Placed
              // right above the keypad, as in custom-amount-info (Money "Move").
              <TouchableOpacity
                onPress={() => setIsPickerOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={`To ${selectedAccount.nickname}, ${maskA11yLabel(selectedAccount)}`}
                testID="bank-withdraw-to-row"
              >
                <Box
                  className="flex-row items-center justify-between gap-4"
                  style={{
                    minHeight: 34,
                    paddingHorizontal: 8,
                    // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- matches pay-with-row.styles.ts exactly
                    paddingBottom: 10,
                  }}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                  >
                    To
                  </Text>
                  <Box className="min-w-0 flex-1 flex-row items-center justify-end gap-2">
                    {/* Bank name truncates; last 4 digits and chevron stay visible. */}
                    <Box className="min-w-0 shrink flex-row items-center">
                      <Text
                        variant={TextVariant.BodyMd}
                        fontWeight={FontWeight.Medium}
                        color={TextColor.TextDefault}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        className="shrink"
                      >
                        {selectedAccount.bankName}
                      </Text>
                      <Text
                        variant={TextVariant.BodyMd}
                        fontWeight={FontWeight.Medium}
                        color={TextColor.TextDefault}
                      >
                        {` ••••\u00A0${selectedAccount.mask.replace(/\D/g, '').slice(-4)}`}
                      </Text>
                    </Box>
                    <Icon
                      name={IconName.ArrowDown}
                      size={IconSize.Sm}
                      color={IconColor.IconAlternative}
                    />
                  </Box>
                </Box>
              </TouchableOpacity>
            ) : null}
            <DepositKeyboard
              value={value}
              onChange={setValue}
              onPercentagePress={handlePercentage}
              onDonePress={handleContinue}
              hasInput={typed > 0}
              hasMax
              doneLabel="Continue"
              // Same as custom-amount-info: isDoneDisabled={hasBlockingAlert}.
              isDoneDisabled={Boolean(visibleError)}
            />
          </Box>
        </Box>
        {!isInput ? (
          <Box
            className="absolute inset-x-0 bottom-0 px-4"
            // Review matches custom-amount-info.styles: rows stack with no gap,
            // 16px to the CTA, 16px bottomBlock padding above the safe area.
            style={{ paddingBottom: insets.bottom + 16 }}
          >
            {selectedAccount ? (
              // Same layout as the confirmations "Pay with" row (PayWithRowLayout in
              // confirmations/components/rows/pay-with-row), labelled "To". Placed
              // right above the keypad, as in custom-amount-info (Money "Move").
              <TouchableOpacity
                onPress={() => setIsPickerOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={`To ${selectedAccount.nickname}, ${maskA11yLabel(selectedAccount)}`}
                testID="bank-withdraw-to-row"
              >
                <Box
                  className="flex-row items-center justify-between gap-4"
                  style={{
                    minHeight: 34,
                    paddingHorizontal: 8,
                    // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- matches pay-with-row.styles.ts exactly
                    paddingBottom: 10,
                  }}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextAlternative}
                  >
                    To
                  </Text>
                  <Box className="min-w-0 flex-1 flex-row items-center justify-end gap-2">
                    {/* Bank name truncates; last 4 digits and chevron stay visible. */}
                    <Box className="min-w-0 shrink flex-row items-center">
                      <Text
                        variant={TextVariant.BodyMd}
                        fontWeight={FontWeight.Medium}
                        color={TextColor.TextDefault}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                        className="shrink"
                      >
                        {selectedAccount.bankName}
                      </Text>
                      <Text
                        variant={TextVariant.BodyMd}
                        fontWeight={FontWeight.Medium}
                        color={TextColor.TextDefault}
                      >
                        {` ••••\u00A0${selectedAccount.mask.replace(/\D/g, '').slice(-4)}`}
                      </Text>
                    </Box>
                    <Icon
                      name={IconName.ArrowDown}
                      size={IconSize.Sm}
                      color={IconColor.IconAlternative}
                    />
                  </Box>
                </Box>
              </TouchableOpacity>
            ) : null}
            {/* Same as CustomAmountTotals: skeleton rows while Loading. */}
            {stage === 'loading' ? (
              <Box>
                <InfoRowSkeleton testId="bank-withdraw-arrival-skeleton" />
                <InfoRowSkeleton testId="bank-withdraw-fee-skeleton" />
                <InfoRowSkeleton testId="bank-withdraw-network-skeleton" />
                <InfoRowSkeleton testId="bank-withdraw-receive-skeleton" />
              </Box>
            ) : (
              <Box testID="bank-withdraw-review-rows">
                <Row
                  label="Est. arrival"
                  value={arrivalEstimate(selectedAccount?.rail ?? 'ACH')}
                />
                <Row
                  labelChildren={
                    // InfoRow pulls label-only children 4px left
                    // (labelContainerWithoutLabel); ml-1 puts it back in line.
                    <Box className="ml-1">
                      <ProcessingFeeLabel
                        onInfo={() => setIsFeeInfoOpen(true)}
                        isEstimate
                        testID="bank-withdraw-review-processing-fee-info"
                      />
                    </Box>
                  }
                  value={formatLocal(currency, quote.totalFees)}
                />
                <Row label="Network fee">
                  <PaidByMetaMask />
                </Row>
                <Row
                  label={EST_RECEIVE_LABEL}
                  value={formatLocal(currency, quote.received)}
                />
              </Box>
            )}
            <Box className="mt-4">
              <Button
                variant={ButtonVariant.Primary}
                size={ButtonSize.Lg}
                isFullWidth
                isDisabled={stage !== 'review'}
                isLoading={isSubmitting}
                loadingText="Confirming"
                onPress={handleSubmit}
                testID="bank-withdraw-confirm"
              >
                Submit
              </Button>
            </Box>
          </Box>
        ) : null}
      </Box>
      {isFeeInfoOpen ? (
        <ProcessingFeeSheet onClose={() => setIsFeeInfoOpen(false)} />
      ) : null}
      {isPickerOpen ? (
        <BottomSheet
          ref={pickerRef}
          goBack={() => setIsPickerOpen(false)}
          testID="bank-withdraw-account-picker"
          keyboardAvoidingViewEnabled={false}
        >
          <BottomSheetHeader onClose={() => closePicker()}>
            Withdraw to
          </BottomSheetHeader>
          {/* No extra bottom padding: DS BottomSheet already pads the safe area. */}
          <Box>
            {pickerAccounts.map((account) => (
              <AccountRow
                key={account.id}
                title={account.nickname}
                subtitle={
                  isOtherPath
                    ? `${account.holderName} · ${accountSubtitle(account)}`
                    : accountSubtitle(account)
                }
                accessibilityLabel={`${account.nickname}, ${account.bankName}, ${maskA11yLabel(account)}`}
                icon={IconName.Bank}
                bankName={account.bankName}
                isSelected={account.id === selectedAccount?.id}
                hideChevron
                onPress={() =>
                  closePicker(() => bankWithdrawActions.selectAccount(account))
                }
                testID={`bank-withdraw-picker-account-${account.id}`}
              />
            ))}
            <AccountRow
              title={
                isOtherPath
                  ? "Add someone else's account"
                  : 'Add a new bank account'
              }
              icon={IconName.Add}
              isAdd
              onPress={() =>
                closePicker(() =>
                  navigation.navigate(BANK_WITHDRAW_SCREENS.ADD_ACCOUNT, {
                    owner: isOtherPath ? 'other' : 'self',
                  }),
                )
              }
              testID="bank-withdraw-picker-add-account"
            />
          </Box>
        </BottomSheet>
      ) : null}
    </Box>
  );
};

export default BankWithdrawAmountView;
