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
 * Reusable Lite ⇄ Pro mode toggle for Perps entry points (TAT-3551).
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
    async (value: string): Promise<boolean> => {
      const nextMode = value as PerpsMode;
      if (nextMode === mode) {
        return false;
      }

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
    [mode, onChange, source, track],
  );

  const liteLabel = strings('perps.mode.lite');
  const proLabel = strings('perps.mode.pro');
  const isPro = mode === PerpsMode.Pro;
  const nextModeLabel = isPro ? liteLabel : proLabel;
  const currentModeLabel = isPro ? proLabel : liteLabel;

  return (
    <PerpsModeSwitchPill
      mode={mode}
      liteLabel={liteLabel}
      proLabel={proLabel}
      enableHaptics={enableHaptics}
      isCapsule={isCapsule}
      onSelectMode={(nextMode) => handleChange(nextMode)}
      accessibilityLabel={strings(
        'perps.mode.active_pill_accessibility_label',
        { mode: currentModeLabel },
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
