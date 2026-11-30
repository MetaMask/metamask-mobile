import {
  Box,
  Button,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import React from 'react';
import { PredictPosition } from '../../types';
import { formatPrice } from '../../utils/format';
import { strings } from '../../../../../../locales/i18n';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import { PREDICT_PICK_ITEM_TEST_IDS } from './PredictPickItem.testIds';

interface PredictPickItemProps {
  position: PredictPosition;
  onCashOut: (position: PredictPosition) => void;
  testID: string;
}

const PredictPickItem: React.FC<PredictPickItemProps> = ({
  position,
  onCashOut,
  testID,
}) => {
  const isOptimistic = position.optimistic ?? false;

  return (
    <Box testID={testID} className="flex-row items-center justify-between py-3">
      <Box>
        <Text variant={TextVariant.BodyMd} className="font-medium">
          {strings('predict.position_pick_info', {
            initialValue: formatPrice(position.initialValue, {
              maximumDecimals: 2,
            }),
            outcome: position.outcome,
          })}
        </Text>
        {isOptimistic ? (
          <Skeleton width={50} height={16} />
        ) : (
          <Text
            variant={TextVariant.BodyMd}
            color={
              position.cashPnl < 0
                ? TextColor.ErrorDefault
                : TextColor.SuccessDefault
            }
            className="font-medium"
            testID={`${PREDICT_PICK_ITEM_TEST_IDS.PREDICT_PICKS_PNL}-${position.id}`}
          >
            {formatPrice(position.cashPnl, { maximumDecimals: 2 })}
          </Text>
        )}
      </Box>
      {!position.claimable && (
        <Button
          variant={ButtonVariant.Secondary}
          // `light:` is a twrnc theme variant that the Tailwind lint config does not know.
          // eslint-disable-next-line tailwindcss/no-custom-classname
          className="light:bg-muted/5"
          onPress={() => onCashOut(position)}
          isDisabled={isOptimistic}
          testID={`${PREDICT_PICK_ITEM_TEST_IDS.PREDICT_PICKS_CASH_OUT_BUTTON}-${position.id}`}
        >
          <Text variant={TextVariant.BodyMd} className="font-medium">
            {strings('predict.cash_out')}
          </Text>
        </Button>
      )}
    </Box>
  );
};

export default PredictPickItem;
