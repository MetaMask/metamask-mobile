import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import {
  BannerAlert,
  BannerAlertSeverity,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../../locales/i18n';

export const END_OF_SERVICE_BANNER_TEST_IDS = {
  BANNER: 'pooled-staking-end-of-service-banner',
  CTA: 'pooled-staking-end-of-service-banner-cta',
};

export interface EndOfServiceBannerProps {
  onActionPress: () => void;
  style?: StyleProp<ViewStyle>;
}

const EndOfServiceBanner = ({
  onActionPress,
  style,
}: EndOfServiceBannerProps) => (
  <View style={style}>
    <BannerAlert
      testID={END_OF_SERVICE_BANNER_TEST_IDS.BANNER}
      severity={BannerAlertSeverity.Warning}
      description={strings('stake.end_of_service_banner.description')}
      actionButtonLabel={strings('stake.end_of_service_banner.cta')}
      actionButtonOnPress={onActionPress}
      actionButtonProps={{ testID: END_OF_SERVICE_BANNER_TEST_IDS.CTA }}
    />
  </View>
);

export default EndOfServiceBanner;
