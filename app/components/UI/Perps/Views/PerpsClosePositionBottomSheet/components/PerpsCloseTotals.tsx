import React from 'react';
import {
  PERPS_CONSTANTS,
  type MarginMode,
  PERPS_DISPLAY_PRECISION,
} from '@metamask/perps-controller';
import {
  KeyValueRow,
  KeyValueRowVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { PerpsClosePositionBottomSheetSelectorsIDs } from '../../../Perps.testIds';
import { formatPercentage } from '../../../utils/formatUtils';
import PerpsMarginModeTag from '../../../components/PerpsMarginModeTag';
import {
  formatCloseSummaryFiat,
  formatSignedCloseSummaryFiat,
  getCloseSummaryPnlColor,
} from '../../../components/PerpsCloseSummary/closeSummaryFormat';

export interface PerpsCloseTotalsProps {
  /** P&L realized by the close; undefined while unavailable. */
  pnl: number | undefined;
  /**
   * The %RoE shown beside the $PnL: the position's actual %RoE
   * (`returnOnEquity × 100`) for market closes, or the RoE at the effective
   * (limit) price for limit closes — the same value the position component
   * renders for a market close. Omitted when nothing is being closed or the
   * value is unavailable.
   */
  roePercentage?: number;
  /** Cash the close returns; undefined while unavailable. */
  receiveAmount: number | undefined;
  /** Margin the close returns, without its P&L. */
  margin?: number;
  /** Margin mode of the close; selects the P&L label and the margin row's tag. */
  marginMode?: MarginMode;
  /** Show the margin row (Close all only). */
  showMargin?: boolean;
  /** Close fee; undefined while unavailable. */
  fees?: number;
  /** Show the fees row (Close all only). */
  showFees?: boolean;
  /**
   * Optional test IDs. A caller with its own selector namespace (the Close
   * all sheet) passes its own IDs; defaults to the close position sheet's.
   */
  testIDs?: {
    marginValue?: string;
    receiveValue?: string;
    pnlValue?: string;
    pnlRow?: string;
    feesValue?: string;
  };
}

/**
 * Margin, P&L, fees and receive rows shared by the close sheets. Shows margin
 * and fees only when `showMargin` / `showFees` is set.
 */
const PerpsCloseTotals: React.FC<PerpsCloseTotalsProps> = ({
  pnl,
  roePercentage,
  receiveAmount,
  margin,
  marginMode,
  showMargin = false,
  fees,
  showFees = false,
  testIDs,
}) => {
  const marginValueTestID =
    testIDs?.marginValue ??
    PerpsClosePositionBottomSheetSelectorsIDs.MARGIN_VALUE;
  const receiveValueTestID =
    testIDs?.receiveValue ??
    PerpsClosePositionBottomSheetSelectorsIDs.TOTAL_VALUE;
  const pnlValueTestID =
    testIDs?.pnlValue ?? PerpsClosePositionBottomSheetSelectorsIDs.TOTAL_PNL;
  const pnlRowTestID =
    testIDs?.pnlRow ?? PerpsClosePositionBottomSheetSelectorsIDs.TOTAL_PNL_ROW;

  const receiveRow = (
    <KeyValueRow
      variant={KeyValueRowVariant.Summary}
      className="h-8"
      keyLabel={strings('perps.close_position.total_receive')}
      value={formatCloseSummaryFiat(receiveAmount)}
      valueTextProps={{
        testID: receiveValueTestID,
      }}
    />
  );

  return (
    <>
      {showMargin ? (
        <KeyValueRow
          variant={KeyValueRowVariant.Summary}
          className="h-8"
          keyLabel={strings('perps.close_position.margin')}
          keyEndAccessory={
            marginMode ? (
              <PerpsMarginModeTag
                marginMode={marginMode}
                testID={
                  PerpsClosePositionBottomSheetSelectorsIDs.MARGIN_MODE_TAG
                }
              />
            ) : undefined
          }
          value={formatCloseSummaryFiat(margin)}
          valueTextProps={{
            testID: marginValueTestID,
          }}
        />
      ) : null}

      {!showFees ? receiveRow : null}

      <KeyValueRow
        variant={KeyValueRowVariant.Summary}
        className="h-8"
        // One native element carries the label with its value for automation.
        accessible
        testID={pnlRowTestID}
        keyLabel={strings(
          // Cross margin never holds the P&L, so it is not "included".
          marginMode === 'cross'
            ? 'perps.close_position.pnl'
            : 'perps.close_position.included_pnl',
        )}
        value={
          pnl === undefined
            ? PERPS_CONSTANTS.FallbackDataDisplay
            : `${formatSignedCloseSummaryFiat(pnl)}${
                roePercentage !== undefined
                  ? ` (${formatPercentage(roePercentage, PERPS_DISPLAY_PRECISION.RoePercent)})`
                  : ''
              }`
        }
        valueTextProps={{
          color: getCloseSummaryPnlColor(pnl),
          testID: pnlValueTestID,
        }}
      />

      {showFees ? (
        <KeyValueRow
          variant={KeyValueRowVariant.Summary}
          className="h-8"
          keyLabel={strings('perps.close_position.fees')}
          value={formatCloseSummaryFiat(fees)}
          valueTextProps={{
            testID: testIDs?.feesValue,
          }}
        />
      ) : null}

      {showFees ? receiveRow : null}
    </>
  );
};

export default PerpsCloseTotals;
