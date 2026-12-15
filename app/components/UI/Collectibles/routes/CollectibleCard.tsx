import React, { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Button,
  ButtonIcon,
  ButtonIconSize,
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
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';
import { useHeaderGlassInset } from '../../../../component-library/components-temp/HeaderGlass';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { useBoolean } from '../../../hooks/useBoolean';
import { useFormatters } from '../../../hooks/useFormatters';
import { View } from '../../primitives/View';
import { SwipeToConfirmButton } from '../components/SwipeToConfirmButton';
import { CardDetails, CardDetailsSkeleton } from '../components/CardDetails';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { useRevealedCard } from '../hooks/useRevealedCard';
import { useShareCard } from '../hooks/useShareCard';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';
import { SoldBalancePill, SoldCardFooter } from '../components/SoldCard';

export function CollectibleCard() {
  const { style } = useTailwind();
  const { params } =
    useRoute<
      RouteProp<CollectiblesStackParamList, typeof collectiblesRoutes.card>
    >();
  const navigation =
    useNavigation<NativeStackNavigationProp<CollectiblesStackParamList>>();
  const { formatCurrency } = useFormatters();
  const {
    data: card,
    isEnabled,
    isFetching,
    isPaused,
    refetch,
  } = useRevealedCard(params);
  const isLoading = !card && isEnabled && isFetching;
  const { value: isSold, setTrue: setSold } = useBoolean();
  const { top: safeAreaTop } = useSafeAreaInsets();
  const { inset: headerInset, onLayout: onHeaderLayout } = useHeaderGlassInset(
    true,
    safeAreaTop,
  );
  const handleShare = useShareCard(
    card ? { name: card.name, imageUrl: card.imageUrl } : undefined,
  );
  const [expiredAt, setExpiredAt] = useState<number>();
  const offer = card?.buyback;
  const expiresAt = offer?.expiresAt;

  useEffect(() => {
    if (expiresAt === undefined) return;
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) return;
    const timer = setTimeout(() => setExpiredAt(expiresAt), remaining);
    return () => clearTimeout(timer);
  }, [expiresAt]);

  const isOfferActive = () =>
    expiresAt === undefined ||
    (expiredAt !== expiresAt && Date.now() < expiresAt);
  const amount =
    offer?.status === 'available' &&
    offer.amount !== undefined &&
    isOfferActive()
      ? formatCurrency(usdFromBaseUnits(offer.amount), 'USD')
      : undefined;

  const openBuyback = () => {
    if (!amount || !isOfferActive()) return;

    // Buyback will be implemented here
    setSold();
  };

  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={style('flex-1 bg-background-default')}
      testID={
        isSold ? collectiblesTestIds.soldCard : collectiblesTestIds.revealedCard
      }
    >
      <HeaderStandardGlass
        onLayout={onHeaderLayout}
        includesTopInset
        title={isSold ? <SoldBalancePill /> : undefined}
        onClose={isSold ? () => navigation.goBack() : undefined}
        closeButtonProps={
          isSold
            ? {
                accessibilityLabel: strings('navigation.close'),
                testID: collectiblesTestIds.soldCardClose,
              }
            : undefined
        }
        endAccessory={
          card && !isSold ? (
            <CapsuleGlass className="justify-center">
              <ButtonIcon
                iconName={IconName.Share}
                size={ButtonIconSize.Md}
                accessibilityLabel={strings('browser.share')}
                onPress={() => {
                  handleShare().catch(() => undefined);
                }}
              />
            </CapsuleGlass>
          ) : undefined
        }
      />
      <ScrollView
        contentContainerStyle={[
          style('grow px-4'),
          { paddingTop: headerInset },
        ]}
      >
        {card && <CardDetails card={card} isSold={isSold} />}

        {isLoading && <CardDetailsSkeleton />}

        {!card && !isLoading && (
          <View className="items-center p-6">
            <View
              className="h-60 w-40 items-center justify-center gap-3 rounded-xl bg-muted p-3"
              testID={collectiblesTestIds.revealedCardError}
            >
              <Icon
                name={IconName.Danger}
                size={IconSize.Lg}
                color={IconColor.IconAlternative}
              />
              <Text
                variant={TextVariant.BodySm}
                color={TextColor.TextAlternative}
                className="text-center"
              >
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
                size={ButtonSize.Sm}
                onPress={() => {
                  refetch().catch(() => undefined);
                }}
                isDisabled={!isEnabled || isPaused}
              >
                {strings('collectibles.revealed_card.retry')}
              </Button>
            </View>
          </View>
        )}
      </ScrollView>

      <View className="gap-3 px-4 pb-4 pt-7">
        {card && isSold ? (
          <SoldCardFooter card={card} />
        ) : isLoading ? (
          <>
            <Skeleton className="h-12 w-full rounded-full" />
            <Skeleton className="h-12 w-full rounded-full" />
          </>
        ) : (
          <>
            {amount ? (
              <SwipeToConfirmButton
                label={strings('collectibles.revealed_card.confirm_buyback', {
                  amount,
                })}
                testID={collectiblesTestIds.buybackSlider}
                onConfirm={openBuyback}
              />
            ) : card ? (
              <Text
                variant={TextVariant.BodySm}
                color={TextColor.TextAlternative}
                className="text-center"
              >
                {strings('collectibles.revealed_card.buyback_unavailable')}
              </Text>
            ) : null}

            <Button
              isFullWidth
              variant={ButtonVariant.Secondary}
              onPress={() =>
                navigation.popTo(
                  collectiblesRoutes.home,
                  { tab: 'collection' },
                  { merge: true },
                )
              }
              testID={collectiblesTestIds.keepCard}
            >
              {strings('collectibles.revealed_card.keep_card')}
            </Button>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}
