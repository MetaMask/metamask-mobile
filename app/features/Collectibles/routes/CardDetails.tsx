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
import { strings } from '../../../../locales/i18n';
import HeaderStandardGlass from '#app/component-library/components-temp/HeaderStandardGlass';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { View } from '#app/components/UI/primitives/View';
import {
  CardDetails,
  CardDetailsSkeleton,
} from '#app/features/Collectibles/components/CardDetails';
import {
  CardInfo,
  CardInfoSkeleton,
} from '#app/features/Collectibles/components/cards/CardInfo';
import { CardOptionsSheet } from '#app/features/Collectibles/components/cards/CardOptionsSheet';
import type { SheetRef } from '#app/features/Collectibles/components/Sheet';
import { SwipeToConfirmButton } from '#app/features/Collectibles/components/SwipeToConfirmButton';
import {
  hourMs,
  minuteMs,
} from '#app/features/Collectibles/Collectibles.constants';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { useCollectiblesCard } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesCard';
import { usePackType } from '#app/features/Collectibles/hooks/collectibles-api/usePackType';
import { useCurrentTime } from '#app/features/Collectibles/hooks/useCurrentTime';
import { useShareCard } from '#app/features/Collectibles/hooks/useShareCard';
import { usePackPartnerAccount } from '#app/features/Collectibles/providers/pack-partner/hooks/usePackPartnerAccount';
import { usdFromBaseUnits } from '#app/features/Collectibles/providers/pack-partner/utils/format';
import type {
  collectiblesRoutes,
  CollectiblesStackParamList,
} from '#app/features/Collectibles/routeNames';
import { BuySheet } from '#app/features/Collectibles/routes/BuySheet';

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

interface OwnerFooterProps {
  buybackAmount?: string;
  timeLeftMs?: number;
  isPulled: boolean;
}

function OwnerFooter({
  buybackAmount,
  timeLeftMs,
  isPulled,
}: OwnerFooterProps) {
  if (buybackAmount) {
    return (
      <>
        <SwipeToConfirmButton
          label={strings('collectibles.revealed_card.confirm_buyback', {
            amount: buybackAmount,
          })}
          testID={collectiblesTestIds.buybackSlider}
          onConfirm={() => undefined}
        />
        {timeLeftMs !== undefined && (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {getTimeLeftLabel(timeLeftMs)}
          </Text>
        )}
      </>
    );
  }

  return (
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
  );
}

interface OpenPackFooterProps {
  packType?: string | null;
}

function OpenPackFooter({ packType }: OpenPackFooterProps) {
  const buySheetRef = useRef<SheetRef>(null);
  const { data: packDetails, isError } = usePackType(packType ?? '', {
    enabled: Boolean(packType),
  });

  const isSoldOut = packDetails?.availableCount === 0;
  const canOpen = Boolean(packType && packDetails && !isError && !isSoldOut);

  return (
    <>
      <Button
        isFullWidth
        size={ButtonSize.Lg}
        isDisabled={!canOpen}
        onPress={() => buySheetRef.current?.present()}
      >
        {strings('collectibles.card_details.open_pack')}
      </Button>

      <BuySheet ref={buySheetRef} packType={packType ?? undefined} />
    </>
  );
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
  const account = usePackPartnerAccount();
  const optionsSheetRef = useRef<SheetRef>(null);

  const isOwner = Boolean(card?.owner && card.owner === account?.address);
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
          card && isOwner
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

        {card &&
          (isOwner ? (
            <OwnerFooter
              buybackAmount={buybackAmount}
              timeLeftMs={timeLeftMs}
              isPulled={isPulled}
            />
          ) : (
            <OpenPackFooter packType={card.sourcePackType} />
          ))}
      </View>

      {card && isOwner && (
        <CardOptionsSheet
          ref={optionsSheetRef}
          showTransfer={Boolean(buybackAmount) || isPulled}
          showReplay={Boolean(buybackAmount) && isPulled}
        />
      )}
    </SafeAreaView>
  );
}
