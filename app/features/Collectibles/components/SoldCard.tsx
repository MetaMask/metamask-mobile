import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  AvatarTokenSize,
  Button,
  ButtonVariant,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { View } from '#app/components/UI/primitives/View';
import { usdcSolana } from '#app/components/UI/PayWith/constants';
import { getPackPartnerSettlement } from '../providers/pack-partner/utils/network';
import QuickBuyTokenIcon from '#app/components/UI/QuickBuy/components/QuickBuyTokenIcon';
import { receivedAmountMarker } from '../Collectibles.constants';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';
import { collectiblesTestIds } from '../Collectibles.testIds';
import type { ApiCard } from '../services/clients/CollectiblesApiCard.schema';
import { useUsdcBalance } from '../providers/pack-partner/hooks/useUsdcBalance';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';

interface Props {
  card: Omit<ApiCard, 'external_id'>;
}

export function SoldBalancePill({ assetId }: { assetId: string }) {
  const { formatNumber } = useFormatters();
  const settlement = getPackPartnerSettlement(assetId);
  const usdcBalance = useUsdcBalance(assetId);

  if (
    !settlement ||
    usdcBalance.status !== 'ready' ||
    usdcBalance.baseUnits === undefined
  )
    return null;

  return (
    <View
      className="flex-row items-center gap-2 rounded-full bg-muted px-3 py-1.5"
      testID={collectiblesTestIds.soldCardBalance}
    >
      <QuickBuyTokenIcon
        token={{ ...usdcSolana, address: assetId, chainId: settlement.chainId }}
        size={AvatarTokenSize.Xs}
      />
      <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
        {formatNumber(usdFromBaseUnits(usdcBalance.baseUnits), {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}
      </Text>
    </View>
  );
}

export function SoldCardFooter({ card }: Props) {
  const navigation =
    useNavigation<NativeStackNavigationProp<CollectiblesStackParamList>>();
  const { formatNumber } = useFormatters();
  const amount = card.buyback?.amount;
  const [receivedStart, receivedEnd] = strings(
    'collectibles.sold_card.received',
    { amount: receivedAmountMarker },
  ).split(receivedAmountMarker);

  function openAgain() {
    navigation.popTo(
      collectiblesRoutes.home,
      { openBuySheet: card.sourcePackType ?? true },
      { merge: true },
    );
  }

  return (
    <>
      {amount ? (
        <Text
          variant={TextVariant.BodyMd}
          className="text-center"
          testID={collectiblesTestIds.soldCardReceived}
        >
          {receivedStart}
          <Text variant={TextVariant.BodyMd} className="text-accent01-normal">
            {formatNumber(usdFromBaseUnits(amount), {
              signDisplay: 'exceptZero',
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </Text>
          {receivedEnd}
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
  );
}
