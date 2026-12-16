import React, { useRef } from 'react';
import { ScrollView } from 'react-native';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Button,
  ButtonSize,
  ButtonVariant,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { useFormatters } from '../../../hooks/useFormatters';
import { View } from '../../primitives/View';
import { CardDetails, CardDetailsSkeleton } from '../components/CardDetails';
import { CardInfo, CardInfoSkeleton } from '../components/CardInfo';
import { CardOptionsSheet } from '../components/CardOptionsSheet';
import type { SheetRef } from '../components/Sheet';
import { SwipeToConfirmButton } from '../components/SwipeToConfirmButton';
import { hourMs, minuteMs } from '../Collectibles.constants';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { useCollectiblesCard } from '../hooks/collectibles-api/useCollectiblesCard';
import { useCurrentTime } from '../hooks/useCurrentTime';
import { useShareCard } from '../hooks/useShareCard';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';
import type {
  collectiblesRoutes,
  CollectiblesStackParamList,
} from '../routeNames';

function getTimeLeftLabel(timeLeftMs: number) {
  if (timeLeftMs < hourMs) {
    return strings('collectibles.card_details.minutes_left', {
      count: Math.max(1, Math.floor(timeLeftMs / minuteMs)),
    });
  }

  return strings('collectibles.card_details.hours_left', {
    count: Math.floor(timeLeftMs / hourMs),
  });
}

export function CardDetailsScreen() {
  const { style } = useTailwind();
  const navigation = useNavigation();
  const { params } =
    useRoute<
      RouteProp<
        CollectiblesStackParamList,
        typeof collectiblesRoutes.cardDetails
      >
    >();
  const { formatCurrency } = useFormatters();
  const {
    data: card,
    isLoading,
    isEnabled,
    isPaused,
    refetch,
  } = useCollectiblesCard(params.cardId, true);
  const now = useCurrentTime(minuteMs);
  const handleShare = useShareCard(
    card ? { name: card.name, imageUrl: card.imageUrl } : undefined,
  );
  const optionsSheetRef = useRef<SheetRef>(null);

  const offer = card?.buyback;
  const timeLeftMs =
    offer?.expiresAt === undefined ? undefined : offer.expiresAt - now;
  const buybackAmount =
    offer?.status === 'available' &&
    offer.amount !== undefined &&
    (timeLeftMs === undefined || timeLeftMs > 0)
      ? formatCurrency(usdFromBaseUnits(offer.amount), 'USD')
      : undefined;
  const isPulled = Boolean(card?.memoId);

  return (
    <SafeAreaView
      style={style('flex-1 bg-background-default')}
      testID={collectiblesTestIds.cardDetails}
    >
      <HeaderStandardGlass
        isFloating={false}
        backdrop="none"
        onBack={() => navigation.goBack()}
        backButtonProps={{ accessibilityLabel: strings('navigation.back') }}
        endButtonIconProps={
          card
            ? [
                {
                  iconName: IconName.MoreHorizontal,
                  accessibilityLabel: strings(
                    'collectibles.card_details.more_actions',
                  ),
                  onPress: () => optionsSheetRef.current?.present(),
                },
                {
                  iconName: IconName.Share,
                  accessibilityLabel: strings('browser.share'),
                  onPress: () => {
                    handleShare().catch(() => undefined);
                  },
                },
              ]
            : undefined
        }
      />

      <ScrollView contentContainerStyle={style('grow px-4 pb-6')}>
        {card && (
          <>
            <CardDetails card={card} />
            <CardInfo card={card} />
          </>
        )}

        {isLoading && (
          <>
            <CardDetailsSkeleton />
            <CardInfoSkeleton />
          </>
        )}

        {!card && !isLoading && (
          <View className="items-center gap-3 rounded-xl bg-muted p-5">
            <Icon
              name={IconName.Danger}
              size={IconSize.Lg}
              color={IconColor.IconAlternative}
            />
            <Text variant={TextVariant.BodyMd} className="text-center">
              {strings('collectibles.revealed_card.load_error')}
            </Text>
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              className="text-center"
            >
              {strings('collectibles.revealed_card.card_safe')}
            </Text>
            <Button
              variant={ButtonVariant.Secondary}
              onPress={() => {
                refetch().catch(() => undefined);
              }}
              isDisabled={!isEnabled || isPaused}
            >
              {strings('collectibles.revealed_card.retry')}
            </Button>
          </View>
        )}
      </ScrollView>

      <View className="gap-3 p-4">
        {isLoading && <Skeleton className="h-12 w-full rounded-full" />}

        {card && buybackAmount && (
          <SwipeToConfirmButton
            label={strings('collectibles.revealed_card.confirm_buyback', {
              amount: buybackAmount,
            })}
            testID={collectiblesTestIds.buybackSlider}
            onConfirm={() => undefined}
          />
        )}

        {card && !buybackAmount && (
          <Button
            isFullWidth
            size={ButtonSize.Lg}
            variant={ButtonVariant.Secondary}
            startIconName={isPulled ? IconName.Refresh : IconName.Send}
          >
            {isPulled
              ? strings('collectibles.card_details.replay_reveal')
              : strings('collectibles.card_details.transfer')}
          </Button>
        )}

        {buybackAmount && timeLeftMs !== undefined && (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {getTimeLeftLabel(timeLeftMs)}
          </Text>
        )}
      </View>

      {card && (
        <CardOptionsSheet
          ref={optionsSheetRef}
          showTransfer={Boolean(buybackAmount) || isPulled}
          showReplay={Boolean(buybackAmount) && isPulled}
        />
      )}
    </SafeAreaView>
  );
}
