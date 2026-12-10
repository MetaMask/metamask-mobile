import React from 'react';
import { ScrollView } from 'react-native';
import {
  StackActions,
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Button,
  ButtonVariant,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Skeleton,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { useFormatters } from '../../../hooks/useFormatters';
import { View } from '../../primitives/View';
import { CardDetails, CardDetailsSkeleton } from '../components/CardDetails';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { useRevealedCard } from '../hooks/useRevealedCard';
import { mockRevealedCard } from '../mocks/revealedCard';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';
import type { ApiCard } from '../services/clients/CollectiblesApiCard.schema';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';

export function SoldCard() {
  const { style } = useTailwind();
  const { params } =
    useRoute<
      RouteProp<CollectiblesStackParamList, typeof collectiblesRoutes.soldCard>
    >();
  const navigation = useNavigation();
  const { formatToken } = useFormatters();
  const { data, isEnabled, isFetching, isPaused, refetch } =
    useRevealedCard(params);
  const card: Omit<ApiCard, 'external_id'> | undefined =
    params && 'mockPurchase' in params ? mockRevealedCard : data;
  const isLoading = !card && isEnabled && isFetching;
  const amount = card?.buyback?.amount;
  const packType = card?.sourcePackType;

  function openAgain() {
    if (packType) {
      navigation.dispatch(
        StackActions.replace(collectiblesRoutes.buySheet, { packType }),
      );
      return;
    }
    navigation.goBack();
  }

  return (
    <SafeAreaView
      style={style('flex-1 bg-background-default')}
      testID={collectiblesTestIds.soldCard}
    >
      <HeaderStandardGlass
        isFloating={false}
        backdrop="none"
        onClose={() => navigation.goBack()}
        closeButtonProps={{
          accessibilityLabel: strings('navigation.close'),
          testID: collectiblesTestIds.soldCardClose,
        }}
      />
      <ScrollView contentContainerStyle={style('grow justify-center px-4')}>
        {card && <CardDetails card={card} isSold />}

        {isLoading && <CardDetailsSkeleton />}

        {!card && !isLoading && (
          <View
            className="items-center gap-3 rounded-xl bg-muted p-5"
            testID={collectiblesTestIds.soldCardError}
          >
            <Icon
              name={IconName.Danger}
              size={IconSize.Lg}
              color={IconColor.IconAlternative}
            />
            <Text variant={TextVariant.BodyMd} className="text-center">
              {strings('collectibles.revealed_card.load_error')}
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

      <View className="gap-3 px-4 pb-4 pt-7">
        {isLoading ? (
          <>
            <Skeleton className="h-6 w-2/3 self-center" />
            <Skeleton className="h-12 w-full rounded-full" />
          </>
        ) : (
          <>
            {amount ? (
              <Text variant={TextVariant.BodyMd} className="text-center">
                {strings('collectibles.sold_card.received', {
                  amount: formatToken(usdFromBaseUnits(amount), 'USDC', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }),
                })}
              </Text>
            ) : null}

            <Button
              isFullWidth
              variant={ButtonVariant.Primary}
              onPress={openAgain}
              testID={collectiblesTestIds.soldCardOpenAgain}
            >
              {strings('collectibles.sold_card.open_again')}
            </Button>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}
