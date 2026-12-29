import BigNumber from 'bignumber.js';
import React from 'react';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import type { PredictOrderReceipt } from '../../../types';
import { formatCents } from '../../../utils/formatCents';
import { formatContractCount } from '../../../utils/formatShares';
import { formatFeeUsd, formatUsd } from '../../../utils/formatUsd';

import { OrderDataRow } from './OrderDataRow';
import { PredictOrderFlowTestIds } from './PredictOrderFlow.testIds';

interface StatusIconProps {
  iconName: IconName;
  color: IconColor;
  background: string;
}

/** The legacy Order outcome treatment: a tinted circle behind one icon. */
const StatusIcon = ({ iconName, color, background }: StatusIconProps) => (
  <Box
    className={`size-12 items-center justify-center rounded-full ${background}`}
  >
    <Icon name={iconName} size={IconSize.Xl} color={color} />
  </Box>
);

/** The heading of a resolved receipt, also announced when an unresolved
 * Order reaches it. Unresolved statuses share the reconciling title. */
export const getReceiptTitle = (receipt: PredictOrderReceipt): string => {
  const isSell = receipt.action === 'sell';
  switch (receipt.status) {
    case 'filled':
      return strings(
        isSell
          ? 'predict_next.order_receipt.sell_filled_title'
          : 'predict_next.order_receipt.filled_title',
      );
    case 'partially_filled':
      return strings(
        isSell
          ? 'predict_next.order_receipt.sell_partial_title'
          : 'predict_next.order_receipt.partial_title',
      );
    case 'not_filled':
      return strings('predict_next.order_receipt.not_filled_title');
    case 'rejected':
      return strings('predict_next.order_receipt.rejected_title');
    case 'needs_manual_review':
      return strings('predict_next.order_receipt.needs_review_title');
    case 'pending':
    case 'submitted':
    case 'reconciliation_required':
      return strings('predict_next.order_receipt.reconciling_title');
  }
  const unhandledStatus: never = receipt.status;
  throw new Error(
    `Unhandled Predict order receipt status: ${String(unhandledStatus)}`,
  );
};

/** The execution values the Venue reported, rendered only when reported.
 * Fill fields are projected as fixed-point decimal strings, identical
 * across actions; only the spend and proceeds rows are action-specific. */
const FillRows = ({
  receipt,
}: {
  receipt: PredictOrderReceipt;
}): React.JSX.Element => {
  const fee =
    receipt.action === 'buy' ? receipt.chargedFee : (receipt.fee ?? undefined);

  return (
    <>
      {receipt.filledContracts !== null && (
        <OrderDataRow
          label={strings('predict_next.order_receipt.filled_contracts')}
          value={formatContractCount(receipt.filledContracts)}
          testID={PredictOrderFlowTestIds.FILLED_CONTRACTS}
        />
      )}
      {receipt.averageFillPrice !== null && (
        <OrderDataRow
          label={strings('predict_next.order_receipt.average_fill_price')}
          value={formatCents(receipt.averageFillPrice)}
          testID={PredictOrderFlowTestIds.AVERAGE_FILL_PRICE}
        />
      )}
      {fee !== undefined && (
        <OrderDataRow
          label={strings('predict_next.order_preview.fee')}
          value={formatFeeUsd(fee)}
          testID={PredictOrderFlowTestIds.FEE}
        />
      )}
      {receipt.action === 'buy' ? (
        <>
          {receipt.actualDebit !== undefined && (
            <OrderDataRow
              label={strings('predict_next.order_receipt.actual_spend')}
              value={formatUsd(receipt.actualDebit)}
              testID={PredictOrderFlowTestIds.ACTUAL_SPEND}
              bold
            />
          )}
          {receipt.payoutExposure !== null && (
            <OrderDataRow
              label={strings('predict_next.order_receipt.payout_exposure')}
              value={formatUsd(receipt.payoutExposure)}
              valueColor={TextColor.SuccessDefault}
              testID={PredictOrderFlowTestIds.PAYOUT_EXPOSURE}
            />
          )}
        </>
      ) : (
        // What was sold and what it credited, never a profit figure.
        <>
          {receipt.actualProceeds !== null && (
            <OrderDataRow
              label={strings('predict_next.order_preview.proceeds')}
              value={formatUsd(receipt.actualProceeds)}
              testID={PredictOrderFlowTestIds.PROCEEDS}
            />
          )}
          {receipt.netProceeds !== null && (
            <OrderDataRow
              label={strings('predict_next.order_preview.net_proceeds')}
              value={formatUsd(receipt.netProceeds)}
              testID={PredictOrderFlowTestIds.NET_PROCEEDS}
              bold
            />
          )}
        </>
      )}
    </>
  );
};

/** What the last manual check found: nothing new, or no answer at all. */
export interface OrderCheckStatus {
  message: string;
  testID: string;
}

interface OrderReconcilingOutcomeProps {
  isRechecking: boolean;
  /** Keep checking is disabled; leaving never is. */
  areActionsDisabled?: boolean;
  /** What the last manual check found, until the Order resolves. */
  checkStatus?: OrderCheckStatus;
  onKeepChecking: () => void;
  onDone: () => void;
}

/**
 * A committed Order whose outcome nobody has confirmed yet: the receipt
 * says the backend is still resolving it, or the Commit's answer was lost.
 * Not an error: the Order may have filled. Keep checking only reads the
 * operation, and leaving hands it to the completion notification.
 */
export const OrderReconcilingOutcome = ({
  isRechecking,
  areActionsDisabled = false,
  checkStatus,
  onKeepChecking,
  onDone,
}: OrderReconcilingOutcomeProps): React.JSX.Element => (
  <Box
    className="items-center gap-3 py-6"
    testID={PredictOrderFlowTestIds.RECEIPT_RECONCILING}
  >
    <StatusIcon
      iconName={IconName.ClockFilled}
      color={IconColor.InfoDefault}
      background="bg-info-muted"
    />
    <Text variant={TextVariant.HeadingSm} accessibilityRole="header">
      {strings('predict_next.order_receipt.reconciling_title')}
    </Text>
    <Text
      variant={TextVariant.BodyMd}
      color={TextColor.TextAlternative}
      className="text-center"
    >
      {strings('predict_next.order_receipt.reconciling_sheet_description')}
    </Text>
    {checkStatus ? (
      <Text
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
        className="text-center"
        testID={checkStatus.testID}
      >
        {checkStatus.message}
      </Text>
    ) : null}
    <Box className="w-full gap-2">
      <Button
        variant={ButtonVariant.Primary}
        size={ButtonSize.Lg}
        isFullWidth
        isLoading={isRechecking}
        onPress={onKeepChecking}
        isDisabled={areActionsDisabled}
        testID={PredictOrderFlowTestIds.KEEP_CHECKING}
      >
        {strings('predict_next.order_receipt.keep_checking')}
      </Button>
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Lg}
        isFullWidth
        onPress={onDone}
        testID={PredictOrderFlowTestIds.DONE}
      >
        {strings('predict_next.order_receipt.done')}
      </Button>
    </Box>
  </Box>
);

/** Reconciliation proved a committed Order never reached the Venue: the
 * answer to "did I buy" is no, and nothing moved. */
export const OrderNotPlacedOutcome = ({
  action,
  areActionsDisabled = false,
  onRequote,
}: {
  action: PredictOrderReceipt['action'];
  areActionsDisabled?: boolean;
  onRequote: () => void;
}): React.JSX.Element => (
  <Box
    className="items-center gap-3 py-6"
    testID={PredictOrderFlowTestIds.ORDER_NOT_PLACED}
  >
    <StatusIcon
      iconName={IconName.Warning}
      color={IconColor.WarningDefault}
      background="bg-warning-muted"
    />
    <Text variant={TextVariant.HeadingSm} accessibilityRole="header">
      {strings('predict_next.order_notification.not_placed_title')}
    </Text>
    <Text
      variant={TextVariant.BodyMd}
      color={TextColor.TextAlternative}
      className="text-center"
    >
      {strings(
        action === 'sell'
          ? 'predict_next.order_receipt.sell_not_placed_description'
          : 'predict_next.order_notification.not_placed_description',
      )}
    </Text>
    <Button
      variant={ButtonVariant.Primary}
      size={ButtonSize.Lg}
      isFullWidth
      onPress={onRequote}
      isDisabled={areActionsDisabled}
      testID={PredictOrderFlowTestIds.REQUOTE}
    >
      {strings('predict_next.order_receipt.requote')}
    </Button>
  </Box>
);

interface OrderReceiptOutcomeProps {
  receipt: PredictOrderReceipt;
  /** The Outcome label the committed Order transacted, for position context. */
  outcomeLabel: string;
  /** The quoted average price the Order tried to execute at, for the
   * not-filled copy. */
  quotedPrice: string;
  isRechecking: boolean;
  /** The sheet is stale: re-quote and keep-checking are disabled. The
   * service keeps observing the operation either way. */
  areActionsDisabled?: boolean;
  /** What the last manual check of an unresolved receipt found. */
  checkStatus?: OrderCheckStatus;
  onKeepChecking: () => void;
  onRequote: () => void;
  onDone: () => void;
}

/**
 * The receipt-driven Order outcomes. One Order produces exactly one Order
 * Receipt; every status renders honestly, for either Order Action.
 *
 * `filled` and `partially_filled` are successes; the partial copy always
 * states the filled quantity and what became of the rest — canceled for a
 * buy, still held in the Position for a sell. `not_filled` reuses the
 * legacy Order-not-filled treatment (market busy, nothing moved) with a
 * re-quote affordance. `rejected` states that the venue refused the Order
 * and nothing changed, with a re-quote affordance. `pending`, `submitted`,
 * and `reconciliation_required` mean the backend is still resolving the
 * true outcome; the keep-checking affordance reads the existing operation.
 *
 * A sell never renders a profit or loss figure: canonical Positions carry
 * no cost basis.
 */
export const OrderReceiptOutcome = ({
  receipt,
  outcomeLabel,
  quotedPrice,
  isRechecking,
  areActionsDisabled = false,
  checkStatus,
  onKeepChecking,
  onRequote,
  onDone,
}: OrderReceiptOutcomeProps): React.JSX.Element => {
  const isSell = receipt.action === 'sell';
  switch (receipt.status) {
    case 'filled':
    case 'partially_filled': {
      const isPartial = receipt.status === 'partially_filled';
      // Fill fields are fixed-point decimal strings for either action;
      // '7.00' renders as the bare count 7.
      const filled = new BigNumber(receipt.filledContracts ?? '0');
      const filledLabel = formatContractCount(filled);
      const remainder = formatContractCount(
        BigNumber.max(new BigNumber(receipt.quotedContracts).minus(filled), 0),
      );
      return (
        <Box
          className="items-center gap-3 py-6"
          testID={
            isPartial
              ? PredictOrderFlowTestIds.RECEIPT_PARTIALLY_FILLED
              : PredictOrderFlowTestIds.RECEIPT_FILLED
          }
        >
          <StatusIcon
            iconName={IconName.Check}
            color={IconColor.SuccessDefault}
            background="bg-success-muted"
          />
          <Text variant={TextVariant.HeadingSm}>
            {getReceiptTitle(receipt)}
          </Text>
          {isPartial && (
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
              className="text-center"
              testID={PredictOrderFlowTestIds.REMAINDER}
            >
              {strings(
                isSell
                  ? 'predict_next.order_receipt.sell_partial_description'
                  : 'predict_next.order_receipt.partial_description',
                {
                  filled: filledLabel,
                  quoted: formatContractCount(receipt.quotedContracts),
                  remainder,
                },
              )}
            </Text>
          )}
          <Text
            variant={TextVariant.BodyMd}
            testID={PredictOrderFlowTestIds.POSITION_CONTEXT}
          >
            {strings(
              isSell
                ? 'predict_next.order_receipt.sold_context'
                : 'predict_next.order_receipt.position_context',
              {
                contracts: filledLabel,
                outcome: outcomeLabel,
              },
            )}
          </Text>
          <Box className="w-full gap-2">
            <FillRows receipt={receipt} />
          </Box>
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={onDone}
            testID={PredictOrderFlowTestIds.DONE}
          >
            {strings('predict_next.order_preview.done')}
          </Button>
        </Box>
      );
    }
    case 'not_filled':
      return (
        <Box
          className="items-center gap-3 py-6"
          testID={PredictOrderFlowTestIds.RECEIPT_NOT_FILLED}
        >
          <StatusIcon
            iconName={IconName.Warning}
            color={IconColor.WarningDefault}
            background="bg-warning-muted"
          />
          <Text variant={TextVariant.HeadingSm}>
            {getReceiptTitle(receipt)}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings(
              isSell
                ? 'predict_next.order_receipt.sell_not_filled_description'
                : 'predict_next.order_receipt.not_filled_description',
              { price: quotedPrice },
            )}
          </Text>
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={onRequote}
            isDisabled={areActionsDisabled}
            testID={PredictOrderFlowTestIds.REQUOTE}
          >
            {strings('predict_next.order_receipt.requote')}
          </Button>
        </Box>
      );
    case 'rejected':
      return (
        <Box
          className="items-center gap-3 py-6"
          testID={PredictOrderFlowTestIds.RECEIPT_REJECTED}
        >
          <StatusIcon
            iconName={IconName.Warning}
            color={IconColor.ErrorDefault}
            background="bg-error-muted"
          />
          <Text variant={TextVariant.HeadingSm}>
            {getReceiptTitle(receipt)}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings(
              isSell
                ? 'predict_next.order_receipt.sell_rejected_description'
                : 'predict_next.order_receipt.rejected_description',
            )}
          </Text>
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={onRequote}
            isDisabled={areActionsDisabled}
            testID={PredictOrderFlowTestIds.REQUOTE}
          >
            {strings('predict_next.order_receipt.requote')}
          </Button>
        </Box>
      );
    case 'needs_manual_review':
      // Unresolved financial outcome: automatic scans have stopped. Do not
      // invite a new order or imply the original order was not filled.
      return (
        <Box
          className="items-center gap-3 py-6"
          testID={PredictOrderFlowTestIds.RECEIPT_NEEDS_REVIEW}
        >
          <StatusIcon
            iconName={IconName.ClockFilled}
            color={IconColor.WarningDefault}
            background="bg-warning-muted"
          />
          <Text
            variant={TextVariant.HeadingSm}
            accessibilityRole="header"
            testID={PredictOrderFlowTestIds.RECEIPT_NEEDS_REVIEW_TITLE}
          >
            {getReceiptTitle(receipt)}
          </Text>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('predict_next.order_receipt.needs_review_description')}
          </Text>
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            onPress={onDone}
            isDisabled={areActionsDisabled}
            testID={PredictOrderFlowTestIds.DONE}
          >
            {strings('predict_next.order_receipt.done')}
          </Button>
        </Box>
      );
    case 'pending':
    case 'submitted':
    case 'reconciliation_required':
      return (
        <OrderReconcilingOutcome
          isRechecking={isRechecking}
          areActionsDisabled={areActionsDisabled}
          checkStatus={checkStatus}
          onKeepChecking={onKeepChecking}
          onDone={onDone}
        />
      );
  }
  const unhandledStatus: never = receipt.status;
  throw new Error(`Unhandled Predict order receipt status: ${unhandledStatus}`);
};
