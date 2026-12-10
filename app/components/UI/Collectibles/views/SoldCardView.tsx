import React from 'react';
import { ScrollView } from 'react-native';
import { StackActions, useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Button,
  ButtonVariant,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import HeaderStandardGlass from '../../../../component-library/components-temp/HeaderStandardGlass';
import { useFormatters } from '../../../hooks/useFormatters';
import { View } from '../../primitives/View';
import { CardDetails } from '../components/CardDetails';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { collectiblesRoutes } from '../routeNames';
import type { ApiCard } from '../services/clients/CollectiblesApiCard.schema';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';

interface Props {
  card: Omit<ApiCard, 'external_id'>;
}

export function SoldCardView({ card }: Props) {
  const { style } = useTailwind();
  const navigation = useNavigation();
  const { formatToken } = useFormatters();
  const amount = card.buyback?.amount;
  const packType = card.sourcePackType;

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
        <CardDetails card={card} isSold />
      </ScrollView>

      <View className="gap-3 px-4 pb-4 pt-7">
        {amount ? (
          <Text
            variant={TextVariant.BodyMd}
            className="text-center"
            testID={collectiblesTestIds.soldCardReceived}
          >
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
      </View>
    </SafeAreaView>
  );
}
