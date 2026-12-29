import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import React from 'react';
import {
  BottomSheet,
  Box,
  ButtonIconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';

import { strings } from '../../../../../../locales/i18n';
import { useParams } from '../../../../../util/navigation/navUtils';
import { BatchSellPriceImpactInfoModalSelectorsIDs } from './BatchSellPriceImpactInfoModal.testIds';
import { BatchSellPriceImpactInfoModalParams } from './BatchSellPriceImpactInfoModal.types';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useSelector } from 'react-redux';
import { useFormatters } from '../../../../hooks/useFormatters';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

export function BatchSellPriceImpactInfoModal() {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppNavigationProp>();
  const { priceImpact } = useParams<BatchSellPriceImpactInfoModalParams>();
  const { formatPercentWithMinThreshold } = useFormatters();
  const parsedPriceImpact = Number(priceImpact);
  const formattedPriceImpact = Number.isFinite(parsedPriceImpact)
    ? formatPercentWithMinThreshold(parsedPriceImpact)
    : formatPercentWithMinThreshold(0, { minimumFractionDigits: 0 });

  return (
    <BottomSheet
      testID={BatchSellPriceImpactInfoModalSelectorsIDs.SHEET}
      goBack={navigation.goBack}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={navigation.goBack}
        closeButtonProps={{
          size: ButtonIconSize.Md,
          testID: BatchSellPriceImpactInfoModalSelectorsIDs.CLOSE_BUTTON,
        }}
      >
        {strings('bridge.batch_sell_high_price_impact')}
      </BottomSheetHeaderGlass>
      <Box paddingHorizontal={4} paddingTop={2} paddingBottom={4}>
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          testID={BatchSellPriceImpactInfoModalSelectorsIDs.DESCRIPTION}
        >
          {strings('bridge.batch_sell_high_price_impact_description', {
            priceImpact: formattedPriceImpact,
          })}
        </Text>
      </Box>
    </BottomSheet>
  );
}
