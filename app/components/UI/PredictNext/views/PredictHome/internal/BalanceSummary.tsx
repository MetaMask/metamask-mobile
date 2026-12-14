import React from 'react';
import { useSelector } from 'react-redux';
import {
  Box,
  Button,
  ButtonVariant,
  FontFamily,
  SensitiveText,
  SensitiveTextLength,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { typography } from '@metamask/design-tokens';
import { strings } from '../../../../../../../locales/i18n';
import { selectPrivacyMode } from '../../../../../../selectors/preferencesController';
import { useTrackVenueUnavailable } from '../../../analytics/useVenueEvents';
import { PredictError, PredictErrorCode } from '../../../errors';
import type { PredictPortfolioSummary, PredictVenueId } from '../../../types';
import {
  formatUnrealizedPnl,
  formatUsdAmount,
  pnlToneClassName,
} from '../../../utils/portfolioFormatting';
import { PredictHomeTestIds } from '../PredictHome.testIds';
import type { OpenPositionCountState } from './useOpenPositionCount';

/** The PnL and the available balance, on one line, while Positions are open. */
const PnlLine = ({
  summary,
  isHidden,
}: {
  summary: PredictPortfolioSummary;
  isHidden: boolean;
}) => (
  <Box
    className="flex-row items-center"
    testID={PredictHomeTestIds.BALANCE_PNL}
  >
    <SensitiveText
      variant={TextVariant.BodySm}
      className={pnlToneClassName(summary.unrealizedPnl)}
      isHidden={isHidden}
      length={SensitiveTextLength.Long}
    >
      {formatUnrealizedPnl(summary)}
    </SensitiveText>
    <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
      {' · '}
    </Text>
    <SensitiveText
      variant={TextVariant.BodySm}
      color={TextColor.TextAlternative}
      isHidden={isHidden}
      length={SensitiveTextLength.Medium}
    >
      {strings('predict_next.portfolio.available_amount', {
        amount: formatUsdAmount(summary.availableBalance),
      })}
    </SensitiveText>
  </Box>
);

export const SummarySkeleton = (): React.JSX.Element => (
  <Box gap={1} testID={PredictHomeTestIds.BALANCE_LOADING}>
    <Skeleton
      height={typography.sAmountDisplayLg.lineHeight}
      width={156}
      className="rounded-md"
    />
    <Skeleton
      height={typography.sBodySM.lineHeight}
      width={212}
      className="rounded-md"
    />
  </Box>
);

/**
 * Whether the PnL line shows: with open Positions. Without a count, a
 * Summary that has a PnL percent has open Positions with a cost basis.
 */
const hasOpenPositions = (
  openPositions: OpenPositionCountState,
  summary: PredictPortfolioSummary,
): boolean =>
  openPositions.status === 'ready'
    ? openPositions.count > 0
    : summary.unrealizedPnlPercent !== undefined;

/**
 * In place of the balance when the Venue can't be used in the user's region.
 * Showing it is what reports the Venue unavailable: a Home view that renders
 * it sends one `Predict Venue Unavailable`, whatever decided the block.
 */
export const BalanceUnavailableInRegion = ({
  venueId,
}: {
  venueId: PredictVenueId;
}) => {
  useTrackVenueUnavailable({
    venueId,
    reason: 'geo_blocked',
    attemptedAction: 'browse',
  });
  return (
    <Text
      variant={TextVariant.BodyMd}
      testID={PredictHomeTestIds.BALANCE_GEO_BLOCKED}
    >
      {strings('predict_next.unavailable_in_region')}
    </Text>
  );
};

/**
 * The portfolio's total value, and while Positions are open a line with
 * their unrealized PnL and the available balance. A Summary failure shows at
 * once; a loaded Summary waits for the open Positions count, so the line
 * never appears late and moves the actions.
 */
export const BalanceSummary = ({
  venueId,
  summary,
  isLoading,
  error,
  onRetry,
  openPositions,
  depositStatus,
}: {
  venueId: PredictVenueId;
  summary?: PredictPortfolioSummary;
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  openPositions: OpenPositionCountState;
  depositStatus?: React.ReactNode;
}) => {
  const privacyMode = useSelector(selectPrivacyMode);

  if (isLoading) {
    return <SummarySkeleton />;
  }

  // Retrying cannot lift a regional block, so it gets no retry button.
  if (
    !summary &&
    error instanceof PredictError &&
    error.code === PredictErrorCode.GEO_BLOCKED
  ) {
    return <BalanceUnavailableInRegion venueId={venueId} />;
  }

  if (!summary && error) {
    return (
      <Box gap={2} testID={PredictHomeTestIds.BALANCE_ERROR}>
        <Text variant={TextVariant.BodyMd}>
          {strings('predict_next.balance_unavailable.title')}
        </Text>
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {strings('predict_next.balance_unavailable.description')}
        </Text>
        <Box className="self-start">
          <Button
            variant={ButtonVariant.Secondary}
            onPress={onRetry}
            testID={PredictHomeTestIds.BALANCE_RETRY}
          >
            {strings('predict_next.balance_unavailable.retry')}
          </Button>
        </Box>
      </Box>
    );
  }

  if (!summary) {
    return null;
  }

  if (openPositions.status === 'loading') {
    return <SummarySkeleton />;
  }

  const totalValue = formatUsdAmount(summary.totalValue);

  return (
    <Box gap={1} testID={PredictHomeTestIds.BALANCE}>
      <SensitiveText
        variant={TextVariant.AmountDisplayLg}
        fontFamily={FontFamily.Hero}
        isHidden={privacyMode}
        length={SensitiveTextLength.Long}
        accessibilityLabel={
          privacyMode
            ? strings('predict_next.portfolio.value_hidden_accessibility')
            : strings('predict_next.portfolio.value_accessibility', {
                value: totalValue,
              })
        }
        testID={PredictHomeTestIds.BALANCE_AMOUNT}
      >
        {totalValue}
      </SensitiveText>
      {hasOpenPositions(openPositions, summary) ? (
        <PnlLine summary={summary} isHidden={privacyMode} />
      ) : null}
      {depositStatus}
    </Box>
  );
};
