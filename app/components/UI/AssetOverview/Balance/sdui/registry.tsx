import React from 'react';
import { View } from 'react-native';
import type { Hex } from '@metamask/utils';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { defineRegistry, useStateValue } from '@json-render/react-native';
import { strings } from '../../../../../../locales/i18n';
import { useStyles } from '../../../../../component-library/hooks';
import BadgeWrapper, {
  BadgePosition,
} from '../../../../../component-library/components/Badges/BadgeWrapper';
import Badge from '../../../../../component-library/components/Badges/Badge/Badge';
import { BadgeVariant } from '../../../../../component-library/components/Badges/Badge/Badge.types';
import Text, {
  TextColor,
  TextVariant,
} from '../../../../../component-library/components/Texts/Text';
import SensitiveText, {
  SensitiveTextLength,
} from '../../../../../component-library/components/Texts/SensitiveText';
import AssetLogo from '../../../Assets/components/AssetLogo/AssetLogo';
import { TOKEN_AMOUNT_BALANCE_TEST_ID } from '../../../AssetElement/index.constants';
import NetworkAssetLogo from '../../../NetworkAssetLogo';
import type { TokenI } from '../../../Tokens/types';
import { NetworkBadgeSource } from '../Balance';
import styleSheet from '../Balance.styles';
import { yourBalanceCatalog } from './catalog';

export const { registry: yourBalanceRegistry } = defineRegistry(
  yourBalanceCatalog,
  {
    components: {
      BalanceSection: ({ props, children }) => {
        const hideTitleHeading = useStateValue<boolean>('/hideTitleHeading');

        return (
          <View>
            {!props.hideTitleHeading && !hideTitleHeading && (
              <Text variant={TextVariant.HeadingMD}>
                {strings(props.titleKey)}
              </Text>
            )}
            {children}
          </View>
        );
      },

      BalanceCard: ({ props }) => {
        const { styles } = useStyles(styleSheet, {});
        const tw = useTailwind();
        const asset = useStateValue<TokenI | undefined>('/asset');
        const privacyMode = Boolean(useStateValue<boolean>('/privacyMode'));
        const priceChangeColor =
          useStateValue<TextColor>('/priceChangeColor') ??
          TextColor.Alternative;

        return (
          <View style={tw`flex-row items-center justify-between py-3`}>
            <View style={tw`mr-3 flex-1 flex-row items-center`}>
              {asset ? (
                <BadgeWrapper
                  style={styles.badgeWrapper}
                  badgePosition={BadgePosition.BottomRight}
                  badgeElement={
                    <Badge
                      variant={BadgeVariant.Network}
                      imageSource={NetworkBadgeSource(asset.chainId as Hex)}
                    />
                  }
                >
                  {asset.isNative ? (
                    <NetworkAssetLogo
                      chainId={asset.chainId as Hex}
                      style={styles.ethLogo}
                      ticker={asset.ticker ?? asset.symbol}
                      big={false}
                      biggest={false}
                      testID={asset.name}
                    />
                  ) : (
                    <AssetLogo asset={asset} />
                  )}
                </BadgeWrapper>
              ) : null}

              <View style={styles.percentageChange}>
                <View style={styles.assetName}>
                  <Text variant={TextVariant.BodyMD}>{props.tokenName}</Text>
                </View>
                {props.secondaryBalance ? (
                  <View style={styles.balanceRow}>
                    <SensitiveText
                      variant={TextVariant.BodySMMedium}
                      style={styles.tokenAmount}
                      isHidden={privacyMode}
                      length={SensitiveTextLength.Short}
                      testID={TOKEN_AMOUNT_BALANCE_TEST_ID}
                    >
                      {props.secondaryBalance}
                    </SensitiveText>
                  </View>
                ) : null}
              </View>
            </View>

            <View style={tw`shrink-0 items-end`}>
              <SensitiveText
                variant={TextVariant.BodyMD}
                isHidden={privacyMode}
                length={SensitiveTextLength.Short}
              >
                {props.mainBalance}
              </SensitiveText>
              {props.priceChange ? (
                <Text
                  variant={TextVariant.BodySMMedium}
                  color={priceChangeColor}
                >
                  {props.priceChange}
                </Text>
              ) : null}
            </View>
          </View>
        );
      },
    },
  },
);
