import React, { useCallback } from 'react';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  PerpsMode,
} from '@metamask/perps-controller';
import { strings } from '../../../../../../locales/i18n';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { PerpsModeToggleSelectorsIDs } from '../../Perps.testIds';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';
import { PERPS_MODE_ANALYTICS_PROPERTY } from '../../utils/perpsModeAnalytics';
import { type PerpsModeToggleProps } from './PerpsModeToggle.types';
import PerpsModeSwitchPill from './PerpsModeSwitchPill';

/**
 * Lite ⇄ Pro mode switch for the Perps market header (TAT-3551).
 *
 * Renders a single outlined pill showing only the active mode. Pro uses the
 * theme-specific gold treatment from Figma; Lite uses neutral tokens. Pressing
 * it requests the opposite mode.
 */
const PerpsModeToggle: React.FC<PerpsModeToggleProps> = ({
  mode,
  onChange,
  source,
  enableHaptics = false,
  isCapsule = false,
}) => {
  const { track } = usePerpsEventTracking();

  const handleChange = useCallback(
    async (nextMode: PerpsMode): Promise<boolean> => {
      // Defer analytics until the parent confirms the mode was applied.
      // Chooser gate handlers return false when they open the sheet instead of
      // switching — otherwise we would count dismissals as mode switches.
      const applied = await onChange?.(nextMode);
      if (applied === false) {
        return false;
      }

      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
        [PERPS_MODE_ANALYTICS_PROPERTY]: nextMode,
        ...(source ? { [PERPS_EVENT_PROPERTY.SOURCE]: source } : {}),
      });
      return true;
    },
    [onChange, source, track],
  );

  const isPro = mode === PerpsMode.Pro;
  const proLabel = strings('perps.mode.pro');
  const liteLabel = strings('perps.mode.lite');
  const currentModeLabel = isPro ? proLabel : liteLabel;
  const nextModeLabel = isPro ? liteLabel : proLabel;

  return (
    <PerpsModeSwitchPill
      currentModeLabel={currentModeLabel}
      isPro={isPro}
      enableHaptics={enableHaptics}
      isCapsule={isCapsule}
      onSwitchRequest={() =>
        handleChange(isPro ? PerpsMode.Lite : PerpsMode.Pro)
      }
      accessibilityLabel={strings(
        'perps.mode.active_pill_accessibility_label',
        {
          mode: currentModeLabel,
        },
      )}
      accessibilityHint={strings('perps.mode.active_pill_accessibility_hint', {
        mode: nextModeLabel,
      })}
      testID={
        isPro
          ? PerpsModeToggleSelectorsIDs.PRO_SEGMENT
          : PerpsModeToggleSelectorsIDs.LITE_SEGMENT
      }
    />
  );
};

export default PerpsModeToggle;
