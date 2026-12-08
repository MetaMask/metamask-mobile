import React from 'react';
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
import { useFormatters } from '../../../hooks/useFormatters';
import { CapsuleGlass } from '../../primitives/CapsuleGlass';
import { View } from '../../primitives/View';
import { CardStats } from '../components/CardDetails';
import { PackArt } from '../components/PackArt';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { useCollectiblesPackTypes } from '../hooks/collectibles-api/useCollectiblesPackTypes';
import { useCollectiblesPackTypeCards } from '../hooks/collectibles-api/useCollectiblesPackTypeCards';
import type { CataloguePack } from '../services/clients/CollectiblesApi.types';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';

function PackDetailSkeleton() {
  return (
    <View
      className="items-center gap-4 px-4"
      testID={collectiblesTestIds.packDetailSkeleton}
    >
      <Skeleton className="h-[420px] w-full rounded-xl" />
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-12 w-full rounded-xl" />
      <Skeleton className="h-4 w-1/2" />
    </View>
  );
}

function PackDetailContent({ pack }: { pack: CataloguePack }) {
  const { formatCurrency, formatNumber } = useFormatters();

  const { cards } = useCollectiblesPackTypeCards(pack.packType);

  const topCardValue = cards.reduce<number | undefined>(
    (max, card) =>
      card.insuredValue == null
        ? max
        : Math.max(max ?? 0, Number(card.insuredValue)),
    undefined,
  );

  return (
    <View className="items-center gap-4 px-4">
      <PackArt
        code={pack.packType}
        imageUrl={pack.imageUrl ?? undefined}
        className="w-full p-3"
        artClassName="h-[420px]"
      />

      <Text
        variant={TextVariant.HeadingLg}
        accessibilityRole="header"
        className="text-center"
      >
        {pack.name}
      </Text>

      <CardStats
        stats={[
          {
            label: strings('collectibles.pack_detail.buyback_rate'),
            value: formatNumber(pack.instantBuybackPercent / 100, {
              style: 'percent',
              maximumFractionDigits: 0,
            }),
          },
          {
            label: strings('collectibles.pack_detail.avg_card_value'),
            value:
              pack.expectedValue == null
                ? undefined
                : formatCurrency(Number(pack.expectedValue) / 1e6, 'USD'),
          },
          {
            label: strings('collectibles.pack_detail.top_card'),
            value:
              topCardValue === undefined
                ? undefined
                : formatCurrency(topCardValue / 1e6, 'USD'),
          },
        ]}
      />

      <View className="flex-row items-center justify-center gap-1">
        <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
          {strings('collectibles.pack_detail.info_provided_by')}
        </Text>
        <Text variant={TextVariant.BodyXs} color={TextColor.TextAlternative}>
          {strings('collectibles.carousel.provider')}
        </Text>
      </View>
    </View>
  );
}

export function PackDetail() {
  const { style } = useTailwind();
  const navigation = useNavigation();
  const { params } =
    useRoute<
      RouteProp<
        CollectiblesStackParamList,
        typeof collectiblesRoutes.packDetail
      >
    >();

  const { data: catalogue, isPending, refetch } = useCollectiblesPackTypes();

  const pack = catalogue?.items.find(
    (item) => item.packType === params.packType,
  );

  return (
    <SafeAreaView
      style={style('flex-1 bg-background-default')}
      testID={collectiblesTestIds.packDetail}
    >
      <View className="flex-1">
        <ScrollView contentContainerStyle={style('pb-6')}>
          {pack && <PackDetailContent pack={pack} />}

          {!pack && isPending && <PackDetailSkeleton />}

          {!pack && !isPending && (
            <View
              className="mx-4 mt-16 items-center gap-3 rounded-xl bg-muted p-5"
              testID={collectiblesTestIds.packDetailError}
            >
              <Icon
                name={IconName.Danger}
                size={IconSize.Lg}
                color={IconColor.IconAlternative}
              />
              <Text variant={TextVariant.BodyMd} className="text-center">
                {strings('collectibles.pack_detail.load_error')}
              </Text>
              <Button
                variant={ButtonVariant.Secondary}
                onPress={() => {
                  refetch().catch(() => undefined);
                }}
              >
                {strings('collectibles.pack_detail.retry')}
              </Button>
            </View>
          )}
        </ScrollView>

        <View
          className="absolute inset-x-0 top-0 flex-row justify-between px-6 pt-2"
          pointerEvents="box-none"
        >
          <CapsuleGlass className="justify-center">
            <ButtonIcon
              iconName={IconName.ArrowLeft}
              size={ButtonIconSize.Md}
              accessibilityLabel={strings('navigation.back')}
              onPress={() => navigation.goBack()}
            />
          </CapsuleGlass>
          <CapsuleGlass className="justify-center">
            <ButtonIcon
              iconName={IconName.Chart}
              size={ButtonIconSize.Md}
              accessibilityLabel={strings('collectibles.pack_detail.stats')}
            />
          </CapsuleGlass>
        </View>
      </View>
    </SafeAreaView>
  );
}
