import React, { useEffect, useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Button,
  ButtonIcon,
  ButtonIconSize,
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
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';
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

export function RevealedCard() {
  const { style } = useTailwind();
  const insets = useSafeAreaInsets();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const { inset, onLayout } = useHeaderGlassInset(isGlassHeader, insets.top);
  const { params } =
    useRoute<
      RouteProp<
        CollectiblesStackParamList,
        typeof collectiblesRoutes.revealedCard
      >
    >();
  const navigation = useNavigation();
  const { formatCurrency } = useFormatters();
  const { card, isLoading, isError, canRetry, refetch } =
    useRevealedCard(params);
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
      ? formatCurrency(Number(offer.amount) / 1e6, 'USD')
      : undefined;

  const openBuyback = () => {
    if (!amount || !isOfferActive()) return;

    Alert.alert(
      strings('collectibles.revealed_card.buyback_placeholder_title'),
      strings('collectibles.revealed_card.buyback_placeholder_message'),
    );
  };

  return (
    <SafeAreaView
      edges={['left', 'right', 'bottom']}
      style={style('flex-1 bg-background-default')}
      testID={collectiblesTestIds.revealedCard}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        includesTopInset
        onLayout={onLayout}
        endAccessory={
          card ? (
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
          style('grow justify-center px-4'),
          { paddingTop: inset },
        ]}
      >
        {isLoading && <CardDetailsSkeleton />}

        {card && <CardDetails card={card} />}

        {isError && (
          <View
            className="items-center gap-3 rounded-xl bg-muted p-5"
            testID={collectiblesTestIds.revealedCardError}
          >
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
              isDisabled={!canRetry}
            >
              {strings('collectibles.revealed_card.retry')}
            </Button>
          </View>
        )}
      </ScrollView>

      <View className="gap-3 px-4 pb-4 pt-7">
        {isLoading ? (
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
              onPress={() => navigation.goBack()}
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
