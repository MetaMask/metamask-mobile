/* eslint-disable react-native/no-inline-styles */
/**
 * DESIGN PROTOTYPE ONLY: activity detail for a mocked bank withdrawal.
 * Two steps: MetaMask → MoonPay, then MoonPay → bank (bank receipt unknown).
 */
import React, { useMemo, useState } from 'react';
import { ScrollView } from 'react-native';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import {
  Box,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
  SectionDivider,
} from '@metamask/design-system-react-native';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import {
  ActivityDetailRow,
  ActivityDetailSection,
} from '../../../../Views/ActivityDetails/components/ActivityDetailsLayout';
import { ActivityDetailsStatus } from '../../../../Views/ActivityDetails/components/ActivityDetailsStatus';
import {
  ActivityDetailsStepTimeline,
  type ActivityDetailsStep,
} from '../../../../Views/ActivityDetails/components/ActivityDetailsStepTimeline';
import I18n from '../../../../../../locales/i18n';
import { getIntlDateTimeFormatter } from '../../../../../util/intl';
import { WITHDRAWAL_LABEL } from './bankWithdrawalDisplay';
import {
  ProcessingFeeLabel,
  ProcessingFeeSheet,
} from './BankWithdrawProcessingFee';
import {
  ActivityDetailsDoItAgainButton,
  ActivityDetailsFooter,
} from '../../../../Views/ActivityDetails/components/ActivityDetailsFooter';
import PendingSpinner from '../../components/PendingSpinner/PendingSpinner';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { BANK_WITHDRAW_SCREENS } from './routes';
import {
  arrivalDate,
  bankWithdrawActions,
  formatLocal,
  formatMusd,
  maskA11yLabel,
  type MockWithdrawal,
  useMockWithdrawals,
} from './mockBankWithdraw';
import { EST_RECEIVE_LABEL, RECEIVED_LABEL } from './estimateCopy';

type Route = RouteProp<
  { params: { withdrawalId: string; fromSubmitted?: boolean } | undefined },
  'params'
>;

function formatDate(ts: number): string {
  const d = new Date(ts);
  const month = getIntlDateTimeFormatter(I18n.locale, {
    month: 'short',
  }).format(d);
  const time = getIntlDateTimeFormatter(I18n.locale, {
    hour: 'numeric',
    minute: 'numeric',
    hour12: true,
  }).format(d);
  return `${month} ${d.getDate()}, ${d.getFullYear()} at ${time}`;
}

function stepSubtitle(ts: number): string {
  const d = new Date(ts);
  const time = getIntlDateTimeFormatter(I18n.locale, {
    hour: 'numeric',
    minute: 'numeric',
    hour12: true,
  }).format(d);
  const month = getIntlDateTimeFormatter(I18n.locale, {
    month: 'short',
  }).format(d);
  return `${time} • ${month} ${d.getDate()}, ${d.getFullYear()}`;
}

function estimatedArrival(w: MockWithdrawal): string {
  if (w.account.rail === 'Pix') return 'In seconds';
  // Same helper as review and Submitted: next weekday, "Dec 9".
  return arrivalDate(w.time);
}

/** Which of the 2 steps are done, in progress, or failed. */
function stepState(w: MockWithdrawal) {
  if (w.status === 'withdrawn') return { done: 2, current: 0, failed: 0 };
  if (w.status === 'failed') {
    const failed = w.failedStep ?? 2;
    return { done: failed - 1, current: 0, failed };
  }
  const current = w.step ?? 2;
  return { done: current - 1, current, failed: 0 };
}

// Same pattern as Perps deposit/withdraw activity
// (ActivityDetailsPerpsStepTimeline): "Steps (1 completed, 1 pending)".
// Placeholder for MoonPay's transaction tracking page (prototype only).
const MOONPAY_TRACKING_LINK = {
  url: 'https://buy.moonpay.com/transaction_receipt',
  title: 'MoonPay',
};

const WithdrawalSteps = ({ w }: { w: MockWithdrawal }) => {
  const sub = stepSubtitle(w.time);
  const { done, current, failed } = stepState(w);
  const labels = ['Sent to MoonPay', `MoonPay sent to ${w.account.bankName}`];
  const steps: ActivityDetailsStep[] = labels.map((label, i) => {
    const n = i + 1;
    // Only "Sent to MoonPay" has a URL (MoonPay's receipt). The bank payout
    // step has none, so no link icon.
    const step = stepFor(label, n);
    return n === 1 && step.status !== 'upcoming'
      ? { ...step, link: MOONPAY_TRACKING_LINK }
      : step;
  });
  function stepFor(label: string, n: number): ActivityDetailsStep {
    if (failed === n) return { label, subtext: 'Failed', status: 'failed' };
    if (current === n) return { label, subtext: 'Pending', status: 'pending' };
    if (n <= done) return { label, subtext: sub, status: 'completed' };
    return { label, status: 'upcoming' };
  }
  const total = labels.length;
  const title =
    w.status === 'withdrawn'
      ? `Steps (${total} completed)`
      : failed
        ? `Steps (${done} completed, 1 failed)`
        : `Steps (${done} completed, ${total - done} pending)`;
  return (
    <ActivityDetailsStepTimeline steps={steps} title={title} isWithdrawStyle />
  );
};

// Same as Money's activity details (PaidByMetaMaskValue): green text only.
const PaidByMetaMask = () => (
  <Text color={TextColor.SuccessDefault}>Paid by MetaMask</Text>
);

// Same as the app's activity details (BridgeDetails, PredictFundsDetails):
// SectionDivider with no margin, spaced by the 8px gap of its container.
// The container's 24px inset lines it up with the rows, like the review page.
const Divider = () => <SectionDivider marginVertical={0} />;

const MoneyBankWithdrawDetailsView = () => {
  const navigation = useNavigation();
  const appNavigation = useNavigation<AppNavigationProp>();
  const { params } = useRoute<Route>();
  const withdrawals = useMockWithdrawals();
  const [isFeeInfoOpen, setIsFeeInfoOpen] = useState(false);
  const w = useMemo(
    () => withdrawals.find((x) => x.id === params?.withdrawalId),
    [withdrawals, params?.withdrawalId],
  );

  if (!w) return null;

  const currency = w.account.currency;
  const failed = w.status === 'failed';
  // MoonPay converts at the live rate when the mUSD arrives, so until then
  // the payout and processing fee are estimates.
  const pending = w.status === 'withdrawing';
  // Standard activity status (Confirmed / Pending / Failed, green / amber / red).
  const status =
    w.status === 'withdrawn' ? 'success' : failed ? 'failed' : 'pending';
  const failedNote = `Your ${formatMusd(w.quote.musdAmount)} is back in your Money account.`;
  // X dismisses like a modal: switch this screen's pop to slide down, then
  // go back (still lands on Money home). Swipe back keeps the side slide.
  const close = () => {
    navigation.setOptions({ animation: 'slide_from_bottom' });
    requestAnimationFrame(() => navigation.goBack());
  };

  return (
    <Box className="flex-1 bg-background-default">
      {/* From the submitted screen the flow is already gone (replaced), so
          show a close X; from the activity list, a back arrow to the list. */}
      <HeaderStandardGlass
        isGlass={false}
        isFloating={false}
        includesTopInset
        title={WITHDRAWAL_LABEL[w.status]}
        // From Money > Activity: standard back arrow to the list (plain
        // goBack, side slide), like other activity details pages.
        onBack={params?.fromSubmitted ? undefined : () => navigation.goBack()}
        onClose={params?.fromSubmitted ? close : undefined}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        {/* Top: same block as the review screen. */}
        {/* Same hero as Money's activity details (MoneyApiActivityDetailsView):
            16px inset, label, 32px token icon, regular DisplayMd amount. */}
        <Box className="gap-1 px-4 pt-4">
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {failed
              ? 'Amount attempted'
              : pending
                ? EST_RECEIVE_LABEL
                : RECEIVED_LABEL}
          </Text>
          {/* Fiat payout, so no token icon. */}
          <Text variant={TextVariant.DisplayMd}>
            {/* Failed: the amount we tried to send, same as the list row. */}
            {formatLocal(
              currency,
              failed ? w.quote.grossLocal : w.quote.received,
            )}
          </Text>
        </Box>
        <Box className="gap-2 px-4 pt-3">
          <Divider />
          {/* Section 1, everything but fees (Bridge / Predict details order). */}
          <ActivityDetailSection>
            {failed ? (
              // Failed: red status, with a right-aligned note in the default
              // color saying where the money went.
              <Box className="min-h-8 flex-row items-start justify-between gap-4 pt-1">
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextAlternative}
                >
                  Status
                </Text>
                <Box className="min-w-0 shrink items-end gap-1">
                  <ActivityDetailsStatus status={status} />
                  <Text
                    variant={TextVariant.BodyMd}
                    color={TextColor.TextDefault}
                    className="text-right"
                  >
                    {failedNote}
                  </Text>
                </Box>
              </Box>
            ) : (
              <ActivityDetailRow
                label="Status"
                value={
                  // Same labels as Money's activity details: Completed /
                  // Pending. Pending adds the animated spinner, like the
                  // Money activity rows.
                  status === 'pending' ? (
                    <Box className="flex-row items-center gap-2">
                      <PendingSpinner />
                      <ActivityDetailsStatus status={status} label="Pending" />
                    </Box>
                  ) : (
                    <ActivityDetailsStatus status={status} label="Completed" />
                  )
                }
              />
            )}
            <ActivityDetailRow label="Date" value={formatDate(w.time)} />
            <ActivityDetailRow
              label="You withdraw"
              value={formatMusd(w.quote.musdAmount)}
            />
            <ActivityDetailRow
              label="To"
              value={
                <Box
                  className="min-w-0 shrink flex-row items-center"
                  accessibilityLabel={`${w.account.bankName}, ${maskA11yLabel(w.account)}`}
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    className="shrink"
                  >
                    {w.account.bankName}
                  </Text>
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                  >
                    {` ${w.account.mask}`}
                  </Text>
                </Box>
              }
            />
            {failed ? null : (
              <ActivityDetailRow
                label="Est. arrival"
                value={estimatedArrival(w)}
              />
            )}
          </ActivityDetailSection>
          <Divider />
          {/* Section 2, fees. */}
          <ActivityDetailSection>
            <Box className="min-h-8 flex-row items-center justify-between gap-4">
              <ProcessingFeeLabel
                onInfo={() => setIsFeeInfoOpen(true)}
                fontWeight={FontWeight.Medium}
                isEstimate={pending}
                testID="bank-withdraw-details-processing-fee-info"
              />
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                className="shrink text-right"
              >
                {formatLocal(currency, w.quote.totalFees)}
              </Text>
            </Box>
            <ActivityDetailRow label="Network fee" value={<PaidByMetaMask />} />
            {/* Ramp sell details' "Total received", once the money has
                arrived. Nothing arrives on a failed withdrawal (Money's
                failed deposit shows a $0.00 total too). */}
            {pending ? null : (
              <ActivityDetailRow
                label="Total received"
                value={formatLocal(currency, failed ? 0 : w.quote.received)}
              />
            )}
          </ActivityDetailSection>
          <Divider />
          {/* Section 3, steps. Extra 4px above so the title sits 12px from the
              line like the 32px rows above, and room before what follows. */}
          <Box className="pb-2 pt-1">
            <WithdrawalSteps w={w} />
          </Box>
        </Box>
      </ScrollView>
      {failed ? (
        // Shared activity footer (Perps / Ramp): restart the withdrawal to
        // the same account. The mUSD is already back in Money.
        <Box className="px-4 pb-8 pt-2">
          <ActivityDetailsFooter>
            <ActivityDetailsDoItAgainButton
              label="Try again"
              onPress={() => {
                bankWithdrawActions.selectAccount(w.account);
                appNavigation.navigate(Routes.MONEY.BANK_WITHDRAW, {
                  screen: BANK_WITHDRAW_SCREENS.AMOUNT,
                });
              }}
            />
          </ActivityDetailsFooter>
        </Box>
      ) : null}
      {isFeeInfoOpen ? (
        <ProcessingFeeSheet onClose={() => setIsFeeInfoOpen(false)} />
      ) : null}
    </Box>
  );
};

export default MoneyBankWithdrawDetailsView;
