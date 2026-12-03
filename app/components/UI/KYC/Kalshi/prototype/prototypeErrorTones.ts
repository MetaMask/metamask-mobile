// PROTOTYPE-DO-NOT-MERGE
import { IconAlertSeverity } from '@metamask/design-system-react-native';
import type { PrototypeErrorTone } from './prototypeErrorScenarios';

/**
 * The board's three tones as the TitleAlert severities on the error screen:
 * neutral uses the info severity (the neutral icon colour), amber the
 * warning and red the danger. The Predictions card doesn't use these: it
 * shows the ID scan art, or the red X on the final row.
 */
export const PROTOTYPE_ERROR_TONE_ALERT: Record<
  PrototypeErrorTone,
  IconAlertSeverity
> = {
  neutral: IconAlertSeverity.Info,
  amber: IconAlertSeverity.Warning,
  red: IconAlertSeverity.Danger,
};
