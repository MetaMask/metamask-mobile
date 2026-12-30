import React, { useMemo } from 'react';
import { Pressable } from 'react-native';
import { BigNumber } from 'bignumber.js';
import {
  BadgeNetwork,
  BadgeWrapper,
  BadgeWrapperPosition,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  SensitiveText,
  SensitiveTextLength,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import AssetLogo from '../../../Assets/components/AssetLogo/AssetLogo';
import { NetworkBadgeSource } from '../../../AssetOverview/Balance/Balance';
import {
  moneyFormatFiat,
  moneySafeTokenFiatCurrency,
} from '../../utils/moneyFormatFiat';
import {
  calculateProjectedEarnings,
  PROJECTION_YEARS,
} from '../../utils/projections';
import { tokenFiatValue } from '../../../Earn/hooks/useMusdConversionTokens';
import { Hex } from '@metamask/byte-utils';
import { isPositiveNumber } from '../../utils/number';
import type { MoneyDepositAsset } from '../../selectors/depositTokens';
import { PotentialEarningsTokenRowTestIds } from './PotentialEarningsTokenRow.testIds';

const PotentialEarningsTokenRow = ({
  token,
  hasSubsidizedFee,
  apyDecimal,
  onCardPress,
  onButtonPress,
  testID,
  privacyMode = false,
}: {
  token: MoneyDepositAsset;
  hasSubsidizedFee: boolean;
  /** APY as a decimal (e.g. 0.04 for 4%). */
  apyDecimal: number;
  onCardPress: () => void;
  onButtonPress: () => void;
  testID?: string;
  /** Whether the balance/projected values should be masked. */
  privacyMode?: boolean;
}) => {
  const tw = useTailwind();
  const fiatCurrency = moneySafeTokenFiatCurrency(token);

  const networkBadgeSource = useMemo(
    () => (token.chainId ? NetworkBadgeSource(token.chainId as Hex) : null),
    [token.chainId],
  );

  const fiatBalance = tokenFiatValue(token);
  const projectedFiatNumber = calculateProjectedEarnings(
    fiatBalance,
    apyDecimal,
    PROJECTION_YEARS,
  );
  const projectedFiatFormatted = moneyFormatFiat(
    new BigNumber(projectedFiatNumber),
    fiatCurrency,
  );

  const balanceFiatFormatted = moneyFormatFiat(
    new BigNumber(fiatBalance),
    fiatCurrency,
  );

  return (
    <Pressable
      onPress={onCardPress}
      style={({ pressed }) =>
        tw.style(
          'w-full flex-row items-center gap-4 px-4 py-3',
          pressed && 'bg-pressed',
        )
      }
      testID={testID}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="flex-1 gap-4"
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          className="min-w-0 flex-1 gap-4"
        >
          <BadgeWrapper
            position={BadgeWrapperPosition.BottomRight}
            badge={
              networkBadgeSource ? (
                <BadgeNetwork
                  src={
                    networkBadgeSource as React.ComponentProps<
                      typeof BadgeNetwork
                    >['src']
                  }
                />
              ) : null
            }
          >
            <AssetLogo
              asset={{
                ...token,
                logo: token.image,
                isETH: token.isNative && token.symbol === 'ETH',
              }}
            />
          </BadgeWrapper>

          <Box className="min-w-0 flex-1">
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              className="min-w-0 gap-1"
            >
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                className="min-w-0 shrink"
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {token.name || token.symbol}
              </Text>
              {hasSubsidizedFee && (
                <Box className="shrink-0 rounded bg-primary-muted px-1.5">
                  <Text
                    variant={TextVariant.BodyXs}
                    fontWeight={FontWeight.Medium}
                    color={TextColor.PrimaryDefault}
                  >
                    {strings('money.potential_earnings.no_fee')}
                  </Text>
                </Box>
              )}
            </Box>
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              className="gap-1"
            >
              <SensitiveText
                variant={TextVariant.BodySm}
                fontWeight={FontWeight.Medium}
                isHidden={privacyMode}
                length={SensitiveTextLength.Medium}
                testID={PotentialEarningsTokenRowTestIds.BALANCE}
              >
                {balanceFiatFormatted}
              </SensitiveText>
              {isPositiveNumber(projectedFiatNumber) && (
                <SensitiveText
                  variant={TextVariant.BodySm}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.SuccessDefault}
                  isHidden={privacyMode}
                  length={SensitiveTextLength.Short}
                  testID={PotentialEarningsTokenRowTestIds.PROJECTED}
                >
                  {`+${projectedFiatFormatted}`}
                </SensitiveText>
              )}
            </Box>
          </Box>
        </Box>

        <Button
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Md}
          onPress={onButtonPress}
          testID={testID ? `${testID}-button` : undefined}
        >
          {strings('money.potential_earnings.add')}
        </Button>
      </Box>
    </Pressable>
  );
};

export default PotentialEarningsTokenRow;
