import React from 'react';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { PredictHomeTestIds } from '../PredictHome.testIds';

/**
 * In place of the balance when Predict could not read whether the account is
 * set up, so Home neither shows a balance it cannot read nor actions that
 * would not work. Without `onRetry` (offline, or the read cannot run) it only
 * says so.
 */
export const AccountStatusUnavailable = ({
  onRetry,
}: {
  onRetry?: () => void;
}): React.JSX.Element => (
  <Box
    className="flex-row items-center gap-3"
    testID={PredictHomeTestIds.ACCOUNT_STATUS_UNAVAILABLE}
  >
    <Text
      variant={TextVariant.BodySm}
      color={TextColor.TextAlternative}
      className="flex-1"
    >
      {strings('predict_next.account_status_unavailable.description')}
    </Text>
    {onRetry ? (
      <Button
        variant={ButtonVariant.Tertiary}
        size={ButtonSize.Sm}
        onPress={onRetry}
        testID={PredictHomeTestIds.ACCOUNT_STATUS_RETRY}
      >
        {strings('predict_next.account_status_unavailable.retry')}
      </Button>
    ) : null}
  </Box>
);
