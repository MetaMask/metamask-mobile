import React, { useCallback } from 'react';
import { TouchableOpacity } from 'react-native';
import { Image } from 'expo-image';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonBaseSize,
  Text,
  TextColor,
  TextVariant,
  FontWeight,
} from '@metamask/design-system-react-native';
import Routes from '../../../../../constants/navigation/Routes';
import I18n from '../../../../../../locales/i18n';
import { getIntlDateTimeFormatter } from '../../../../../util/intl';
import {
  PredictMarket,
  PredictOutcome,
  PredictOutcomeToken,
} from '../../types';
import { PredictEntryPoint } from '../../types/navigation';
import { formatPercentage } from '../../utils/format';
import { PredictEventValues } from '../../constants/eventNames';
import { usePredictActionGuard } from '../../hooks/usePredictActionGuard';
import { usePredictPreviewSheet } from '../../contexts';
import FeaturedCarouselSportCard from './FeaturedCarouselSportCard';
import FeaturedCarouselCardFooter from './FeaturedCarouselCardFooter';
import FeaturedCarouselPayoutRow from './FeaturedCarouselPayoutRow';
import { FEATURED_CAROUSEL_TEST_IDS } from './FeaturedCarousel.testIds';
import { calculateTotalVolume } from './FeaturedCarouselCard.utils';

interface FeaturedCarouselCardProps {
  market: PredictMarket;
  index: number;
  entryPoint?: PredictEntryPoint;
}

const FeaturedCarouselCard: React.FC<FeaturedCarouselCardProps> = ({
  market,
  index,
  entryPoint = PredictEventValues.ENTRY_POINT.PREDICT_FEED,
}) => {
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const { openBuySheet } = usePredictPreviewSheet();
  const { executeGuardedAction } = usePredictActionGuard({ navigation });

  const handleCardPress = useCallback(() => {
    navigation.navigate(Routes.PREDICT.ROOT, {
      screen: Routes.PREDICT.MARKET_DETAILS,
      params: {
        marketId: market.id,
        entryPoint,
        title: market.title,
        image: market.image,
      },
    });
  }, [market, entryPoint, navigation]);

  const handleBuy = useCallback(
    (outcome: PredictOutcome, token: PredictOutcomeToken) => {
      executeGuardedAction(
        () => {
          openBuySheet({
            market,
            outcome,
            outcomeToken: token,
            entryPoint,
          });
        },
        { attemptedAction: PredictEventValues.ATTEMPTED_ACTION.PREDICT },
      );
    },
    [market, entryPoint, executeGuardedAction, openBuySheet],
  );

  if (market.game) {
    return (
      <FeaturedCarouselSportCard
        market={market}
        index={index}
        entryPoint={entryPoint}
      />
    );
  }

  const isBinaryMarket =
    market.outcomes.length === 1 && market.outcomes[0].tokens.length >= 2;

  interface DisplayItem {
    key: string;
    label: string;
    outcome: PredictOutcome;
    token: PredictOutcomeToken;
  }

  const displayItems: DisplayItem[] = isBinaryMarket
    ? market.outcomes[0].tokens.slice(0, 2).map((token) => ({
        key: token.id,
        label: token.title,
        outcome: market.outcomes[0],
        token,
      }))
    : market.outcomes.slice(0, 2).reduce<DisplayItem[]>((acc, outcome) => {
        const token = outcome.tokens[0];
        if (token) {
          acc.push({
            key: outcome.id,
            label: outcome.groupItemTitle || outcome.title,
            outcome,
            token,
          });
        }
        return acc;
      }, []);

  const remainingOptions = isBinaryMarket
    ? 0
    : Math.max(0, market.outcomes.length - 2);
  const totalVolume = calculateTotalVolume(market.outcomes);

  const formattedEndDate = market.endDate
    ? getIntlDateTimeFormatter(I18n.locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date(market.endDate))
    : null;

  return (
    <TouchableOpacity
      testID={FEATURED_CAROUSEL_TEST_IDS.CARD(index)}
      onPress={handleCardPress}
      activeOpacity={0.9}
    >
      <Box className="h-full justify-between rounded-xl bg-section p-4">
        <Box className="flex-1">
          {market.image ? (
            <Box alignItems={BoxAlignItems.Center} className="mb-3">
              <Box className="size-6 overflow-hidden rounded-lg bg-muted">
                <Image
                  source={{ uri: market.image }}
                  style={tw.style('w-full h-full')}
                  contentFit="cover"
                  recyclingKey={market.image}
                />
              </Box>
            </Box>
          ) : null}

          <Text
            testID={FEATURED_CAROUSEL_TEST_IDS.CARD_TITLE(index)}
            variant={TextVariant.HeadingMd}
            color={TextColor.TextDefault}
            numberOfLines={2}
            className="mb-4 text-center"
          >
            {market.title}
          </Text>

          <Box
            flexDirection={BoxFlexDirection.Row}
            justifyContent={BoxJustifyContent.Center}
            className="gap-6"
          >
            {displayItems.map((item, itemIdx) => {
              const percentage = Math.round(item.token.price * 100);

              return (
                <Box
                  key={item.key}
                  testID={FEATURED_CAROUSEL_TEST_IDS.CARD_OUTCOME(
                    index,
                    itemIdx,
                  )}
                  alignItems={BoxAlignItems.Center}
                  className="flex-1"
                >
                  <Text
                    variant={TextVariant.BodyMd}
                    fontWeight={FontWeight.Medium}
                    color={TextColor.TextDefault}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>

                  <FeaturedCarouselPayoutRow price={item.token.price} />

                  <Box className="mt-2 w-full">
                    <Button
                      testID={FEATURED_CAROUSEL_TEST_IDS.CARD_BUY_BUTTON(
                        index,
                        itemIdx,
                      )}
                      onPress={() => handleBuy(item.outcome, item.token)}
                      className="bg-success-muted"
                      isFullWidth
                      size={ButtonBaseSize.Lg}
                    >
                      <Text
                        variant={TextVariant.BodyMd}
                        style={tw.style('font-medium')}
                        color={TextColor.SuccessDefault}
                        numberOfLines={1}
                      >
                        {formatPercentage(percentage)}
                      </Text>
                    </Button>
                  </Box>
                </Box>
              );
            })}
          </Box>
        </Box>

        <FeaturedCarouselCardFooter
          testID={FEATURED_CAROUSEL_TEST_IDS.CARD_FOOTER(index)}
          remainingOptions={remainingOptions}
          timeText={formattedEndDate}
          totalVolume={totalVolume}
        />
      </Box>
    </TouchableOpacity>
  );
};

export default FeaturedCarouselCard;
