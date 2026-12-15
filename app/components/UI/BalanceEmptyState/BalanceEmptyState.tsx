import React from 'react';
import { Image } from 'react-native';
import { useSelector } from 'react-redux';
import {
  Box,
  Button,
  ButtonSize,
  Text,
  TextVariant,
  TextColor,
  BoxBackgroundColor,
  BoxFlexDirection,
  BoxAlignItems,
  BoxJustifyContent,
  FontFamily,
  FontWeight,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../locales/i18n';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { useAnalytics } from '../../hooks/useAnalytics/useAnalytics';
import { getDecimalChainId } from '../../../util/networks';
import { selectChainId } from '../../../selectors/networkController';
import { trace, TraceName } from '../../../util/trace';
import { useRampNavigation } from '../Ramp/hooks/useRampNavigation';
import { RAMPS_BUY_CUF_SURFACE } from '../Ramp/constants/rampsBuyCufTags';
import { BalanceEmptyStateProps } from './BalanceEmptyState.types';
import bankTransferImage from '../../../images/bank-transfer.png';
import { getDetectedGeolocation } from '../../../reducers/fiatOrders';
import { useRampsButtonClickData } from '../Ramp/hooks/useRampsButtonClickData';

/**
 * BalanceEmptyState smart component displays an empty state for wallet balance
 * with an illustration, title, subtitle, and action button that navigates to deposit flow.
 */
const BalanceEmptyState: React.FC<BalanceEmptyStateProps> = ({
  testID = 'balance-empty-state',
  className,
  ...props
}) => {
  const tw = useTailwind();
  const chainId = useSelector(selectChainId);
  const { trackEvent, createEventBuilder } = useAnalytics();
  const rampGeodetectedRegion = useSelector(getDetectedGeolocation);
  const { goToBuy } = useRampNavigation();
  const buttonClickData = useRampsButtonClickData();

  const handleAction = () => {
    goToBuy(undefined, { surface: RAMPS_BUY_CUF_SURFACE.EMPTY_STATE });

    trackEvent(
      createEventBuilder(MetaMetricsEvents.RAMPS_BUTTON_CLICKED)
        .addProperties({
          button_text: 'Add funds',
          location: 'BalanceEmptyState',
          chain_id_destination: getDecimalChainId(chainId),
          ramp_type: 'UNIFIED_BUY_2',
          region: rampGeodetectedRegion,
          is_authenticated: buttonClickData.is_authenticated,
          preferred_provider: buttonClickData.preferred_provider,
          order_count: buttonClickData.order_count,
        })
        .build(),
    );

    trace({
      name: TraceName.LoadRampExperience,
    });
  };

  return (
    <Box
      paddingLeft={4}
      paddingRight={4}
      paddingTop={3}
      paddingBottom={4}
      justifyContent={BoxJustifyContent.Center}
      backgroundColor={BoxBackgroundColor.BackgroundSection}
      gap={5}
      testID={testID}
      {...props}
      className={`rounded-2xl ${className ?? ''}`}
    >
      <Box
        flexDirection={BoxFlexDirection.Column}
        gap={1}
        alignItems={BoxAlignItems.Center}
      >
        <Image
          source={bankTransferImage}
          style={tw.style('w-[100px] h-[100px]')}
          resizeMode="cover"
          testID={`${testID}-image`}
        />
        <Text
          variant={TextVariant.DisplayMd}
          color={TextColor.TextDefault}
          fontFamily={FontFamily.Hero}
          // eslint-disable-next-line tailwindcss/no-unnecessary-arbitrary-value
          className="leading-[32px]"
          testID={`${testID}-title`}
        >
          {strings('wallet.fund_your_wallet')}
        </Text>
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          fontWeight={FontWeight.Medium}
          className="text-center"
          testID={`${testID}-subtitle`}
        >
          {strings('wallet.get_ready_for_web3')}
        </Text>
      </Box>
      <Button
        size={ButtonSize.Lg}
        onPress={handleAction}
        isFullWidth
        testID={`${testID}-action-button`}
      >
        {strings('wallet.add_funds')}
      </Button>
    </Box>
  );
};

export default BalanceEmptyState;
