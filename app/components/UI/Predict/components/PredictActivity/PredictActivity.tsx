import React from 'react';
import { TouchableOpacity } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  FontWeight,
  Icon,
  IconName,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { Image } from 'expo-image';
import { formatPercentage, formatPrice } from '../../utils/format';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { PredictActivityItem, PredictActivityType } from '../../types';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { MonetizedPrimitive } from '../../../../../core/Analytics/MetaMetrics.types';
import {
  ACTIVITY_DETAIL_EVENTS,
  TransactionDetailLocation,
} from '../../../../../core/Analytics/events/transactions';
import { POLYGON_MAINNET_CHAIN_ID } from '../../providers/polymarket/constants';
import { withLegacyPredictVenue } from '../../utils/legacyVenueAnalytics';

interface PredictActivityProps {
  item: PredictActivityItem;
  containerStyle?: string;
}

const activityTitleByType: Record<PredictActivityType, string> = {
  [PredictActivityType.BUY]: strings('predict.transactions.buy_title'),
  [PredictActivityType.SELL]: strings('predict.transactions.sell_title'),
  [PredictActivityType.CLAIM]: strings('predict.transactions.claim_title'),
};

const PredictActivity: React.FC<PredictActivityProps> = ({
  item,
  containerStyle,
}) => {
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const { trackEvent, createEventBuilder } = useAnalytics();
  const isDebit = item.type === PredictActivityType.BUY;
  const signedAmount = `${isDebit ? '-' : '+'}${formatPrice(
    Math.abs(item.amountUsd),
    {
      minimumDecimals: 2,
      maximumDecimals: 2,
    },
  )}`;

  const percentColor =
    (item.percentChange ?? 0) >= 0
      ? 'text-success-default'
      : 'text-error-default';

  const handlePress = () => {
    trackEvent(
      createEventBuilder(ACTIVITY_DETAIL_EVENTS.OPENED)
        .addProperties(
          withLegacyPredictVenue({
            transaction_type: `predict_${item.type.toLowerCase()}`,
            transaction_status: 'confirmed',
            location: TransactionDetailLocation.Home,
            chain_id_source: String(POLYGON_MAINNET_CHAIN_ID),
            chain_id_destination: String(POLYGON_MAINNET_CHAIN_ID),
            monetized_primitive: MonetizedPrimitive.Predict,
          }),
        )
        .build(),
    );

    navigation.navigate(Routes.PREDICT.MODALS.ROOT, {
      screen: Routes.PREDICT.ACTIVITY_DETAIL,
      params: {
        activity: item,
      },
    });
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      style={tw.style(
        'flex-row items-start justify-between w-full p-2',
        containerStyle,
      )}
    >
      <Box className="mr-3 mt-1 size-10 items-center justify-center overflow-hidden rounded-full bg-muted">
        {item.icon ? (
          <Image
            source={{ uri: item.icon }}
            style={tw.style('w-full h-full')}
            accessibilityLabel="activity icon"
          />
        ) : (
          <Icon name={IconName.Activity} />
        )}
      </Box>

      <Box className="flex-1">
        <Text
          fontWeight={FontWeight.Medium}
          numberOfLines={1}
          variant={TextVariant.BodyMd}
        >
          {activityTitleByType[item.type]}
        </Text>
        <Text variant={TextVariant.BodySm} className="text-alternative">
          {item.marketTitle}
        </Text>
      </Box>

      <Box className="ml-3 items-end">
        <Text variant={TextVariant.BodyMd} className="text-alternative">
          {signedAmount}
        </Text>
        {item.percentChange !== undefined ? (
          <Text variant={TextVariant.BodySm} className={percentColor}>
            {formatPercentage(item.percentChange)}
          </Text>
        ) : null}
      </Box>
    </TouchableOpacity>
  );
};

export default PredictActivity;
