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
  ButtonVariant,
  IconName,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import CapsuleGlass from '../../../component-library/components-temp/CapsuleGlass';
import { useHeaderGlassInset } from '../../../component-library/components-temp/HeaderGlass';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import { useBoolean } from '#app/components/hooks/useBoolean';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { View } from '#app/components/UI/primitives/View';
import { SwipeToConfirmButton } from '../components/SwipeToConfirmButton';
import {
  CardSummary,
  CardSummarySkeleton,
} from '#app/features/Collectibles/components/cards/CardSummary';
import { CardLoadError } from '#app/features/Collectibles/components/cards/CardLoadError';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { useRevealedCard } from '../hooks/useRevealedCard';
import { useShareCard } from '../hooks/useShareCard';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';
import { getActiveBuybackUsd } from '#app/features/Collectibles/utils/collection';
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

  const buybackUsd =
    expiresAt !== undefined && expiredAt === expiresAt
      ? undefined
      : getActiveBuybackUsd(offer);
  const amount =
    buybackUsd === undefined ? undefined : formatCurrency(buybackUsd, 'USD');

  function openBuyback() {
    if (getActiveBuybackUsd(offer) === undefined) {
      return;
    }

    setSold();
  }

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
        title={
          isSold && offer?.assetId ? (
            <SoldBalancePill assetId={offer.assetId} />
          ) : undefined
        }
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
        {card && <CardSummary card={card} isSold={isSold} />}

        {isLoading && <CardSummarySkeleton />}

        {!card && !isLoading && (
          <CardLoadError
            onRetry={() => {
              refetch().catch(() => undefined);
            }}
            isDisabled={!isEnabled || isPaused}
            testID={collectiblesTestIds.revealedCardError}
          />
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
