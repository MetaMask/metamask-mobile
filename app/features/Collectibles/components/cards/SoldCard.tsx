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
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { View } from '#app/components/UI/primitives/View';
import { usdcSolanaAssetId } from '#app/components/UI/PayWith/constants';
import { usePayWithTokens } from '#app/components/UI/QuickBuy/hooks/usePayWithTokens';
import QuickBuyTokenIcon from '#app/components/UI/QuickBuy/components/QuickBuyTokenIcon';
import { receivedAmountMarker } from '#app/features/Collectibles/Collectibles.constants';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '#app/features/Collectibles/routeNames';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import type { ApiCard } from '#app/features/Collectibles/services/clients/CollectiblesApiCard.schema';
import { usdFromBaseUnits } from '#app/features/Collectibles/providers/pack-partner/utils/format';

interface Props {
  card: Omit<ApiCard, 'external_id'>;
}

export function SoldBalancePill() {
  const { formatNumber } = useFormatters();
  const { options } = usePayWithTokens();
  const usdc = options.find((token) => token.address === usdcSolanaAssetId);

  if (!usdc?.balance) return null;

  return (
    <View
      className="flex-row items-center gap-2 rounded-full bg-muted px-3 py-1.5"
      testID={collectiblesTestIds.soldCardBalance}
    >
      <QuickBuyTokenIcon token={usdc} size={AvatarTokenSize.Xs} />
      <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
        {formatNumber(Number(usdc.balance), {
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
