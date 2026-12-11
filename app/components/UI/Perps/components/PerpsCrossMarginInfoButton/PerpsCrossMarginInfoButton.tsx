import React, { useCallback, useState } from 'react';
import {
  ButtonIcon,
  ButtonIconSize,
  IconColor,
  IconName,
} from '@metamask/design-system-react-native';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller';
import { strings } from '../../../../../../locales/i18n';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import PerpsBottomSheetTooltip from '../PerpsBottomSheetTooltip';
import PerpsProModalPortal from '../../Views/PerpsProMarketView/components/PerpsProModalPortal';
import { PERPS_INFO_BUTTON_HIT_SLOP } from '../../constants/perpsConfig';
import type { PerpsCrossMarginSurface } from '../../constants/perpsAnalytics';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';

interface PerpsCrossMarginInfoButtonProps {
  /** Whether the venue currently supplies a liquidation price. */
  hasLiquidationPrice: boolean;
  /** Where the button is shown, sent with the explainer analytics event. */
  surface: PerpsCrossMarginSurface;
  /** Market of the position, sent with the explainer analytics event. */
  symbol: string;
  /** Identifies this position's information button within its view. */
  testID: string;
}

/** Explains the shared collateral behind a cross position's liquidation price. */
const PerpsCrossMarginInfoButton = ({
  hasLiquidationPrice,
  surface,
  symbol,
  testID,
}: PerpsCrossMarginInfoButtonProps) => {
  const { track } = usePerpsEventTracking();
  const [isVisible, setIsVisible] = useState(false);
  const handleOpen = useCallback(() => {
    setIsVisible(true);
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.CROSS_MARGIN_EXPLAINER_VIEWED,
      [PERPS_EVENT_PROPERTY.SURFACE]: surface,
      [PERPS_EVENT_PROPERTY.ASSET]: symbol,
    });
  }, [surface, symbol, track]);
  const handleClose = useCallback(() => setIsVisible(false), []);

  return (
    <>
      <ButtonIcon
        iconName={IconName.Info}
        size={ButtonIconSize.Xs}
        iconProps={{ color: IconColor.IconAlternative }}
        accessibilityLabel={strings('perps.cross_position.liquidation_info')}
        hitSlop={PERPS_INFO_BUTTON_HIT_SLOP}
        testID={testID}
        onPress={handleOpen}
      />
      {isVisible && (
        <PerpsProModalPortal onRequestClose={handleClose}>
          <PerpsBottomSheetTooltip
            isVisible
            onClose={handleClose}
            titleMarginMode="cross"
            contentKey={
              hasLiquidationPrice
                ? 'cross_liquidation_price'
                : 'cross_no_liquidation_price'
            }
          />
        </PerpsProModalPortal>
      )}
    </>
  );
};

export default PerpsCrossMarginInfoButton;
