import React from 'react';
import BigNumber from 'bignumber.js';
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
import { PredictError, PredictErrorCode } from '../../../errors';
import type { PredictBalance } from '../../../types';
import { PredictHomeTestIds } from '../PredictHome.testIds';

const formatUsd = (value: string): string =>
  `$${new BigNumber(value).toFixed(2, BigNumber.ROUND_HALF_UP)}`;

export const BalanceSummary = ({
  balance,
  isLoading,
  error,
  onRetry,
  depositStatus,
}: {
  balance?: PredictBalance;
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  depositStatus?: React.ReactNode;
}) => {
  const privacyMode = useSelector(selectPrivacyMode);

  if (isLoading) {
    return (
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
  }

  // Retrying cannot lift a regional block, so it gets no retry button.
  if (
    !balance &&
    error instanceof PredictError &&
    error.code === PredictErrorCode.GEO_BLOCKED
  ) {
    return (
      <Text
        variant={TextVariant.BodyMd}
        testID={PredictHomeTestIds.BALANCE_GEO_BLOCKED}
      >
        {strings('predict_next.unavailable_in_region')}
      </Text>
    );
  }

  if (!balance && error) {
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

  if (!balance) {
    return null;
  }

  return (
    <Box gap={1} testID={PredictHomeTestIds.BALANCE}>
      <SensitiveText
        variant={TextVariant.AmountDisplayLg}
        fontFamily={FontFamily.Hero}
        isHidden={privacyMode}
        length={SensitiveTextLength.Long}
        testID={PredictHomeTestIds.BALANCE_AMOUNT}
      >
        {formatUsd(balance.available)}
      </SensitiveText>
      <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
        {strings('predict_next.available_balance')}
      </Text>
      {depositStatus}
    </Box>
  );
};
