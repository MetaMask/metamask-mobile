import React, { useCallback } from 'react';
import {
  Box,
  BoxFlexDirection,
  Button,
  ButtonSize,
  ButtonVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { useMoneyDepositNavigation } from '../../hooks/useMoneyDepositNavigation';
import { MoneyEarningsViewTestIds } from './MoneyEarningsView.testIds';
import Logger from '../../../../../util/Logger';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import {
  COMPONENT_NAMES,
  MONEY_BUTTON_TYPES,
  SCREEN_NAMES,
} from '../../constants/moneyEvents';

const MoneyEarningsFooter = (): React.ReactElement => {
  const { navigateToMoneyDeposit } = useMoneyDepositNavigation();
  const { trackButtonClicked } = useMoneyAnalytics({
    screen_name: SCREEN_NAMES.MONEY_EARNINGS,
    component_name: COMPONENT_NAMES.MONEY_EARNINGS_VIEW_FOOTER,
  });

  const handleAdd = useCallback(() => {
    navigateToMoneyDeposit({
      // TOOD: Add test coverage for event tracking
      track: ({ redirect_target, button_intent }) => {
        trackButtonClicked({
          button_type: MONEY_BUTTON_TYPES.TEXT,
          button_intent,
          label_key: 'money.earnings.add_funds',
          redirect_target,
        });
      },
    }).catch((error: unknown) => {
      Logger.error(
        error as Error,
        '[MoneyEarningsFooter] Failed to navigate to deposit',
      );
    });
  }, [navigateToMoneyDeposit, trackButtonClicked]);

  return (
    <Box className="px-4">
      <Box flexDirection={BoxFlexDirection.Row}>
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={handleAdd}
          testID={MoneyEarningsViewTestIds.ADD_BUTTON}
        >
          {strings('money.earnings.add_funds')}
        </Button>
      </Box>
    </Box>
  );
};

export default MoneyEarningsFooter;
