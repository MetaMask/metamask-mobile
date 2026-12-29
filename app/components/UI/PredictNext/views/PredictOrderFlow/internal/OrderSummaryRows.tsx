import React, { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';

import { PredictOrderFlowTestIds } from './PredictOrderFlow.testIds';

interface OrderSummaryRowsProps {
  balance?: string;
  onRetry?: () => void;
}

export const OrderSummaryRows = ({
  balance,
  onRetry,
}: OrderSummaryRowsProps): React.ReactElement => {
  const unavailable = Boolean(onRetry);
  useEffect(() => {
    if (unavailable) {
      AccessibilityInfo.announceForAccessibility(
        strings('predict_next.order_preview.balance_unavailable_announcement'),
      );
    }
  }, [unavailable]);

  const pendingLabel = unavailable
    ? strings('predict_next.order_preview.balance_unavailable')
    : strings('predict_next.order_preview.loading_balance');
  return (
    <Box className="flex-row items-center justify-between gap-4 py-2">
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Regular}
        color={TextColor.TextAlternative}
        className="shrink-0"
      >
        {strings('predict_next.order_preview.pay_with')}
      </Text>
      <Box
        className="min-w-0 shrink flex-row items-center justify-end"
        testID={PredictOrderFlowTestIds.PAY_WITH}
      >
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Regular}
          color={TextColor.TextDefault}
          accessibilityRole={unavailable ? 'alert' : undefined}
          numberOfLines={balance ? 1 : undefined}
          ellipsizeMode="tail"
          className="min-w-0 shrink"
        >
          {balance
            ? strings('predict_next.order_preview.predictions_balance')
            : pendingLabel}
        </Text>
        {onRetry && (
          <Button
            variant={ButtonVariant.Tertiary}
            size={ButtonSize.Sm}
            onPress={onRetry}
          >
            {strings('predict_next.order_preview.retry')}
          </Button>
        )}
        {balance ? (
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Regular}
            color={TextColor.TextAlternative}
            numberOfLines={1}
            className="shrink-0"
          >
            {` ($${balance})`}
          </Text>
        ) : null}
      </Box>
    </Box>
  );
};
