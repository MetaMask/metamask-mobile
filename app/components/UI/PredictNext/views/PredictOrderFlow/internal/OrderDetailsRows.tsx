import BigNumber from 'bignumber.js';
import React from 'react';
import {
  Box,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import type { PredictDecimal, PredictOrderPreview } from '../../../types';
import { formatCents } from '../../../utils/formatCents';
import { formatContractCount } from '../../../utils/formatShares';
import { formatFeeUsd, formatUsd } from '../../../utils/formatUsd';
import { getFormatters } from '../../../../../hooks/useFormatters';

import { PredictOrderFlowTestIds } from './PredictOrderFlow.testIds';

/** A price in [0, 1] as odds, with formatCents' rounding: '0.53' → '53%',
 * '0.4651' → '46.5%'. Returns undefined when no finite price is present. */
export const formatOdds = (price?: PredictDecimal): string | undefined => {
  if (price === undefined) {
    return undefined;
  }
  const percent = new BigNumber(price).times(100);
  if (!percent.isFinite()) {
    return undefined;
  }
  return getFormatters().formatNumber(
    percent.decimalPlaces(1).shiftedBy(-2).toNumber(),
    { style: 'percent', maximumFractionDigits: 1 },
  );
};

interface FeeRowProps {
  title: string;
  description?: string;
  amount: string;
  testID: string;
}

const FeeRow = ({ title, description, amount, testID }: FeeRowProps) => (
  <>
    <Box className="flex-row items-start py-4">
      <Box className="flex-1 gap-1 pr-4">
        <Text color={TextColor.TextDefault} variant={TextVariant.BodyMd}>
          {title}
        </Text>
        {description ? (
          <Text color={TextColor.TextAlternative} variant={TextVariant.BodySm}>
            {description}
          </Text>
        ) : null}
      </Box>
      <Text
        color={TextColor.TextDefault}
        variant={TextVariant.BodyMd}
        testID={testID}
      >
        {amount}
      </Text>
    </Box>
    <Box className="border-t border-muted" />
  </>
);

/**
 * The Price details sheet's rows, matching Legacy's layout and reading
 * quoted values verbatim from the Preview. A buy and a Cash Out share the
 * row list; only the order and total figures differ by action.
 *
 * - Prediction order: contracts, per-contract average price, and the order cost (buy) or gross Proceeds (sell).
 * - MetaMask fee / Exchange fee: from `preview.feeBreakdown` when present, falling back to a single Fees row using `preview.fee` when absent/empty.
 * - Total: bold `totalDebit` (buy) or `estimatedNetProceeds` (sell), plus the partial-fill disclaimer note.
 * - Maximum cost (signed), buy only: the worst case the phone signs (ADR-0004). The Buy tap approves it, so a dash stands in until the phone has checked the quote.
 * - Proceeds if fully filled (signed), Cash Out only: the floor the phone signs for the full count. The Cash out tap approves it, so a dash stands in until the phone has checked the quote.
 */
export const OrderDetailsRows = ({
  preview,
  maxCost,
  proceedsIfFullyFilled,
}: {
  preview: PredictOrderPreview;
  /** The signed maximum cost of the quoted buy, once the phone has checked
   * what it would sign. */
  maxCost?: string;
  /** The signed full-fill proceeds of the quoted Cash Out, once the phone
   * has checked what it would sign. */
  proceedsIfFullyFilled?: string;
}) => {
  const signedTotal =
    preview.action === 'buy'
      ? {
          label: strings('predict_next.order_preview.max_cost'),
          value: maxCost,
          testID: PredictOrderFlowTestIds.MAX_COST,
        }
      : {
          label: strings('predict_next.order_preview.proceeds_if_fully_filled'),
          value: proceedsIfFullyFilled,
          testID: PredictOrderFlowTestIds.SIGNED_PROCEEDS,
        };
  const orderAmount =
    preview.action === 'buy' ? preview.orderAmount : preview.estimatedProceeds;
  const total =
    preview.action === 'buy'
      ? preview.totalDebit
      : preview.estimatedNetProceeds;
  const metamaskFee = preview.feeBreakdown?.find(
    (component) => component.source === 'metamask',
  );
  const exchangeFee = preview.feeBreakdown?.find(
    (component) => component.source === 'venue',
  );
  const hasFeeBreakdown =
    metamaskFee !== undefined || exchangeFee !== undefined;

  return (
    <Box testID={PredictOrderFlowTestIds.DETAILS}>
      <FeeRow
        title={strings('predict.fee_summary.prediction_order')}
        description={strings(
          'predict_next.order_preview.prediction_order_description',
          {
            count: formatContractCount(preview.estimatedContracts),
            price: formatCents(preview.averagePrice),
          },
        )}
        amount={formatUsd(orderAmount)}
        testID={PredictOrderFlowTestIds.DETAILS_ORDER_AMOUNT}
      />

      {hasFeeBreakdown ? (
        <>
          {metamaskFee ? (
            <FeeRow
              title={strings('predict.fee_summary.metamask_fee')}
              description={strings(
                'predict.fee_summary.metamask_fee_description',
              )}
              amount={formatFeeUsd(metamaskFee.amount)}
              testID={PredictOrderFlowTestIds.DETAILS_METAMASK_FEE}
            />
          ) : null}
          {exchangeFee ? (
            <FeeRow
              title={strings('predict.fee_summary.exchange_fee')}
              description={strings(
                'predict.fee_summary.exchange_fee_description',
              )}
              amount={formatFeeUsd(exchangeFee.amount)}
              testID={PredictOrderFlowTestIds.DETAILS_EXCHANGE_FEE}
            />
          ) : null}
        </>
      ) : (
        <FeeRow
          title={strings('predict_next.order_preview.fees')}
          amount={formatFeeUsd(preview.fee)}
          testID={PredictOrderFlowTestIds.DETAILS_FEES}
        />
      )}

      <Box className="flex-row items-center justify-between pt-4">
        <Text
          color={TextColor.TextDefault}
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Bold}
        >
          {strings('predict.fee_summary.total')}
        </Text>
        <Text
          color={TextColor.TextDefault}
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Bold}
          testID={PredictOrderFlowTestIds.DETAILS_TOTAL}
        >
          {formatUsd(total)}
        </Text>
      </Box>

      <Box className="flex-row items-center justify-between gap-4 pt-2">
        <Text
          color={TextColor.TextAlternative}
          variant={TextVariant.BodyMd}
          className="shrink"
        >
          {signedTotal.label}
        </Text>
        <Text
          color={TextColor.TextDefault}
          variant={TextVariant.BodyMd}
          testID={signedTotal.testID}
        >
          {signedTotal.value ? formatUsd(signedTotal.value) : '—'}
        </Text>
      </Box>

      <Text
        testID={PredictOrderFlowTestIds.DETAILS_PARTIAL_FILL_NOTE}
        color={TextColor.TextAlternative}
        variant={TextVariant.BodySm}
        className="pt-2"
      >
        {strings('predict.fee_summary.fak_partial_fill_note')}
      </Text>
    </Box>
  );
};
