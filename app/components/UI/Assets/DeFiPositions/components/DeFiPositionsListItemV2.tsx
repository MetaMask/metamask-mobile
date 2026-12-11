import React, { useMemo } from 'react';
import { TouchableOpacity, View } from 'react-native';
import type { DeFiProtocolPositionGroup } from '@metamask/assets-controllers';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import type { Hex } from '@metamask/utils';
import {
  Text,
  TextColor,
  TextVariant,
  FontWeight,
  SensitiveText,
  SensitiveTextLength,
  AvatarGroup,
  AvatarGroupSize,
  AvatarGroupVariant,
  type AvatarTokenProps,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { formatWithThreshold } from '../../../../../util/assets';
import { getSelectedCurrency } from '../../../../../selectors/assets/assets-controller';
import DeFiAvatarWithBadge from '../../../DeFiPositions/DeFiAvatarWithBadge';
import styleSheet from '../../../DeFiPositions/DeFiPositionsListItem.styles';
import { NetworkBadgeSource } from '../../../AssetOverview/Balance/Balance';
import { getLocaleLanguageCode } from '../../../../hooks/useFormatters';
import { useStyles } from '../../../../hooks/useStyles';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { WalletViewSelectorsIDs } from '../../../../Views/Wallet/WalletView.testIds';
import { getMaybeHexChainId } from '../../../../../util/bridge';

interface DeFiPositionsListItemV2Props {
  position: DeFiProtocolPositionGroup;
  privacyMode: boolean;
  /** Hide the amount and disable details when cached fiat values are unverified. */
  showValue?: boolean;
}

const DeFiPositionsListItemV2: React.FC<DeFiPositionsListItemV2Props> = ({
  position,
  privacyMode,
  showValue = true,
}) => {
  const { styles } = useStyles(styleSheet, undefined);
  const { trackEvent, createEventBuilder } = useAnalytics();
  const navigation = useNavigation();
  const currency = useSelector(getSelectedCurrency);

  const hexChainId = useMemo(
    () => getMaybeHexChainId(position.chainId),
    [position.chainId],
  );

  const networkIconAvatar = useMemo(
    () => NetworkBadgeSource(hexChainId as Hex),
    [hexChainId],
  );

  const {
    tokenAvatars,
    tokenNames,
  }: { tokenAvatars: AvatarTokenProps[]; tokenNames: string } = useMemo(() => {
    const icons = position.iconGroup;

    const getTokenStringFromLength: Record<string, () => string> = {
      0: () => '',
      1: () =>
        strings('defi_positions.single_token', {
          symbol: icons[0]?.symbol,
        }),
      2: () =>
        strings('defi_positions.two_tokens', {
          symbol: icons[0]?.symbol,
        }),
      multiple: () =>
        strings('defi_positions.multiple_tokens', {
          symbol: icons[0]?.symbol,
          count: icons.length - 1,
        }),
    };

    const tokenStr =
      getTokenStringFromLength[icons.length] ??
      getTokenStringFromLength.multiple;

    return {
      tokenAvatars: icons.map((icon) => ({
        name: icon.symbol,
        src: icon.avatarValue
          ? {
              uri: icon.avatarValue,
            }
          : undefined,
      })),
      tokenNames: tokenStr(),
    };
  }, [position.iconGroup]);

  const title = position.protocolId;

  return (
    <TouchableOpacity
      testID={WalletViewSelectorsIDs.DEFI_POSITION_LIST_ITEM(title)}
      disabled={!showValue}
      onPress={() => {
        trackEvent(
          createEventBuilder(MetaMetricsEvents.DEFI_PROTOCOL_DETAILS_OPENED)
            .addProperties({
              chain_id: position.chainId,
              protocol_id: position.protocolId,
            })
            .build(),
        );

        navigation.navigate('DeFiProtocolPositionDetails', {
          protocolPositionGroup: position,
          networkIconAvatar,
        });
      }}
      style={styles.listItemWrapper}
    >
      <DeFiAvatarWithBadge
        networkIconAvatar={networkIconAvatar}
        avatarName={title}
        avatarIconUrl={position.protocolIconUrl}
      />

      <View style={styles.contentWrapper}>
        <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
          {title}
        </Text>
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextAlternative}
        >
          {tokenNames}
        </Text>
      </View>

      <View style={styles.balance}>
        {showValue && (
          <SensitiveText
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            isHidden={privacyMode}
            length={SensitiveTextLength.Medium}
          >
            {formatWithThreshold(
              position.marketValue,
              0.01,
              getLocaleLanguageCode(),
              {
                style: 'currency',
                currency,
              },
            )}
          </SensitiveText>
        )}
        <AvatarGroup
          variant={AvatarGroupVariant.Token}
          avatarPropsArr={tokenAvatars}
          size={AvatarGroupSize.Xs}
        />
      </View>
    </TouchableOpacity>
  );
};

export default DeFiPositionsListItemV2;
