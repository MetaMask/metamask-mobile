import React, { memo } from 'react';
import {
  BannerAlert,
  BannerAlertSeverity,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { getPerpsDisplaySymbol } from '@metamask/perps-controller';
import { strings } from '../../../../../../locales/i18n';
import { PerpsOtherExchangePositionBannerSelectorsIDs } from '../../Perps.testIds';
import { PROVIDER_DISPLAY_INFO } from '../PerpsProviderSelector/PerpsProviderSelector.constants';
import type { PerpsOtherExchangePositionBannerProps } from './PerpsOtherExchangePositionBanner.types';

const PerpsOtherExchangePositionBanner = ({
  symbol,
  providerId,
  onViewPosition,
  onDismiss,
  testID = PerpsOtherExchangePositionBannerSelectorsIDs.CONTAINER,
}: PerpsOtherExchangePositionBannerProps) => {
  const message = strings('perps.other_exchange_position.message', {
    symbol: getPerpsDisplaySymbol(symbol),
    exchange: PROVIDER_DISPLAY_INFO[providerId].name,
  });

  return (
    <BannerAlert
      severity={BannerAlertSeverity.Info}
      description={
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {message}{' '}
          <Text
            variant={TextVariant.BodySm}
            fontWeight={FontWeight.Medium}
            color={TextColor.PrimaryDefault}
            className="underline"
            onPress={onViewPosition}
            accessibilityRole="link"
            testID={PerpsOtherExchangePositionBannerSelectorsIDs.VIEW_POSITION}
          >
            {strings('perps.other_exchange_position.view')}
          </Text>
        </Text>
      }
      onClose={onDismiss}
      closeButtonProps={{
        accessibilityLabel: strings('navigation.close'),
        testID: PerpsOtherExchangePositionBannerSelectorsIDs.CLOSE_BUTTON,
      }}
      testID={testID}
    />
  );
};

export default memo(PerpsOtherExchangePositionBanner);
