/* eslint-disable react-native/no-inline-styles */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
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
import InfoRow from '../../../../Views/confirmations/components/UI/info-row';
import InfoRowDivider from '../../../../Views/confirmations/components/UI/info-row-divider';
import { InfoRowVariant } from '../../../../Views/confirmations/components/UI/info-row/info-row';
import BankWithdrawHeader from './BankWithdrawHeader';
import { EST_RECEIVE_LABEL, processingFeeLabel } from './estimateCopy';
import {
  ProcessingFeeInfoButton,
  ProcessingFeeSheet,
} from './BankWithdrawProcessingFee';
import {
  arrivalEstimate,
  bankWithdrawActions,
  buildQuote,
  formatLocal,
  formatMusd,
  formatRate,
  maskA11yLabel,
  MOCK_BASE_RATE,
  useBankWithdrawState,
} from './mockBankWithdraw';
import {
  BANK_WITHDRAW_SCREENS,
  type BankWithdrawStackParamList,
} from './routes';

type Nav = NativeStackNavigationProp<BankWithdrawStackParamList>;

/** Same as MetaMask Pay's DEFAULT_REFRESH_INTERVAL (30s). */
const QUOTE_REFRESH_INTERVAL_MS = 30 * 1000;

// Confirmations InfoRowDivider (8px margin, -8px sides) wrapped so every
// divider lines up with the row content: rows sit in a 16px container and
// InfoRow adds 8px of its own, so the line is inset 24px. InfoRow (Small) has 10px bottom
// padding and no top padding, so pull the divider up 6px: 10 - 6 + 8 = 12px
// above and 8 + 4 = 12px below the line.
const Divider = () => (
  // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- optical offset for InfoRow 10px bottom padding
  <Box className="px-4 pb-1" style={{ marginTop: -6 }}>
    <InfoRowDivider />
  </Box>
);

// Same rows as the MetaMask Pay review (bridge-fee-row, total-row):
// confirmations InfoRow, Small variant; values in default text color.
const Row = ({
  label,
  value,
  valueColor = TextColor.TextDefault,
  accessibilityLabel,
  labelChildren,
  children,
}: {
  label: string;
  labelChildren?: React.ReactNode;
  value?: string;
  valueColor?: TextColor;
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
        color={valueColor}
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

const BankWithdrawReviewView = () => {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { selectedAccount, musdAmount } = useBankWithdrawState();
  const account = selectedAccount;
  const currency = account?.currency ?? 'USD';

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFeeInfoOpen, setIsFeeInfoOpen] = useState(false);
  const [quoteVersion, setQuoteVersion] = useState(0);

  // Mock: each refresh nudges the rate a little.
  const quote = useMemo(() => {
    const drift = quoteVersion > 0 ? 1 + ((quoteVersion % 3) - 1) * 0.0012 : 1;
    return buildQuote(currency, musdAmount, MOCK_BASE_RATE[currency] * drift);
  }, [currency, musdAmount, quoteVersion]);

  // Like MetaMask Pay: re-quote silently in the background, no UI.
  useEffect(() => {
    const t = setInterval(
      () => setQuoteVersion((v) => v + 1),
      QUOTE_REFRESH_INTERVAL_MS,
    );
    return () => clearInterval(t);
  }, []);

  const handleConfirm = useCallback(() => {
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

  if (!account) return null;

  return (
    <Box className="flex-1 bg-default">
      <BankWithdrawHeader title="Review" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
        {/* Top: "You're receiving" amount (ramp confirm layout). px-6 lines
            up with the InfoRow labels below (16 + 8). */}
        <Box className="px-6 pt-4">
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {EST_RECEIVE_LABEL}
          </Text>
          <Text
            variant={TextVariant.DisplayMd}
            fontWeight={FontWeight.Bold}
            className="mt-1"
            testID="bank-withdraw-review-received"
          >
            {formatLocal(currency, quote.received)}
          </Text>
        </Box>
        <Box
          className="px-4"
          // eslint-disable-next-line @metamask/design-tokens/spacing-grid -- optical offset to match the 12px gap above dividers
          style={{ paddingTop: 10 }}
        >
          <Divider />
          <Row label="You withdraw" value={formatMusd(quote.musdAmount)} />
          <Row label="To">
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              className="min-w-0 shrink"
              accessibilityLabel={`${account.nickname}, ${account.bankName}, ${maskA11yLabel(account)}`}
              testID="bank-withdraw-review-to"
            >
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextDefault}
                numberOfLines={1}
                ellipsizeMode="tail"
                className="shrink"
              >
                {account.bankName}
              </Text>
              <Text variant={TextVariant.BodyMd} color={TextColor.TextDefault}>
                {` ${account.mask}`}
              </Text>
            </Box>
          </Row>
          <Row label="Rate" value={formatRate(currency, quote.rate)} />
          <Row
            label="Estimated arrival"
            value={arrivalEstimate(account.rail)}
          />
          <Divider />
          <Row
            label={processingFeeLabel(true)}
            labelChildren={
              <ProcessingFeeInfoButton
                onPress={() => setIsFeeInfoOpen(true)}
                testID="bank-withdraw-review-processing-fee-info"
              />
            }
            value={formatLocal(currency, quote.totalFees)}
          />
          <Row label="Network fee">
            <PaidByMetaMask />
          </Row>
        </Box>
      </ScrollView>

      <Box className="px-4 pt-2" style={{ paddingBottom: insets.bottom + 8 }}>
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          isLoading={isSubmitting}
          loadingText="Confirming"
          onPress={handleConfirm}
          testID="bank-withdraw-confirm"
        >
          Submit
        </Button>
      </Box>
      {isFeeInfoOpen ? (
        <ProcessingFeeSheet onClose={() => setIsFeeInfoOpen(false)} />
      ) : null}
    </Box>
  );
};

export default BankWithdrawReviewView;
