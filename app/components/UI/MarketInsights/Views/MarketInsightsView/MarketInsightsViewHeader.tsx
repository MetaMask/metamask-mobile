import React from 'react';
import {
  Box,
  Text,
  TextVariant,
  IconName,
  ButtonIcon,
  ButtonIconSize,
  BoxFlexDirection,
  BoxAlignItems,
  FontWeight,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { MarketInsightsSelectorsIDs } from '../../MarketInsights.testIds';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';

interface MarketInsightsViewHeaderProps {
  onBackPress: () => void;
}

const MarketInsightsViewHeader: React.FC<MarketInsightsViewHeaderProps> = ({
  onBackPress,
}) => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    alignItems={BoxAlignItems.Center}
    className="p-2"
    testID={MarketInsightsSelectorsIDs.VIEW_HEADER}
  >
    <CapsuleGlass className="size-10 justify-center">
      <ButtonIcon
        iconName={IconName.ArrowLeft}
        size={ButtonIconSize.Md}
        onPress={onBackPress}
      />
    </CapsuleGlass>
    <Box className="flex-1 items-center">
      <Text variant={TextVariant.HeadingSm} fontWeight={FontWeight.Bold}>
        {strings('market_insights.title')}
      </Text>
    </Box>
    <Box className="w-10" />
  </Box>
);

export default MarketInsightsViewHeader;
