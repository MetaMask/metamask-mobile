import React, { memo } from 'react';
import {
  BannerAlert,
  BannerAlertSeverity,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { PerpsLeverageExchangePromptSelectorsIDs } from '../../Perps.testIds';
import { PROVIDER_DISPLAY_INFO } from '../PerpsProviderSelector/PerpsProviderSelector.constants';
import type { PerpsLeverageExchangePromptProps } from './PerpsLeverageExchangePrompt.types';

const PerpsLeverageExchangePrompt = ({
  currentMaxLeverage,
  otherProviderId,
  otherMaxLeverage,
  onSwitch,
  onDismiss,
  testID = PerpsLeverageExchangePromptSelectorsIDs.CONTAINER,
}: PerpsLeverageExchangePromptProps) => {
  const otherName = PROVIDER_DISPLAY_INFO[otherProviderId].name;
  const message = strings('perps.leverage_exchange_prompt.message', {
    current: currentMaxLeverage,
    other: otherName,
    higher: otherMaxLeverage,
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
            onPress={onSwitch}
            accessibilityRole="link"
            testID={PerpsLeverageExchangePromptSelectorsIDs.SWITCH}
          >
            {strings('perps.leverage_exchange_prompt.switch', {
              other: otherName,
            })}
          </Text>
        </Text>
      }
      onClose={onDismiss}
      closeButtonProps={{
        accessibilityLabel: strings('navigation.close'),
        testID: PerpsLeverageExchangePromptSelectorsIDs.CLOSE_BUTTON,
      }}
      testID={testID}
    />
  );
};

export default memo(PerpsLeverageExchangePrompt);
