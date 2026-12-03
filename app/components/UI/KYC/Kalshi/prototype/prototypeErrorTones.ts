// PROTOTYPE-DO-NOT-MERGE
import {
  AvatarIconSeverity,
  IconAlertSeverity,
  IconName,
} from '@metamask/design-system-react-native';
import type { PrototypeErrorTone } from './prototypeErrorScenarios';

/**
 * The board's three tones as MMDS severities, so the card's icon and the
 * screen's TitleAlert icon match: neutral uses the info severity (the
 * neutral icon colour), amber the warning (!) and red the danger (X).
 */
export const PROTOTYPE_ERROR_TONE_ALERT: Record<
  PrototypeErrorTone,
  IconAlertSeverity
> = {
  neutral: IconAlertSeverity.Info,
  amber: IconAlertSeverity.Warning,
  red: IconAlertSeverity.Danger,
};

/** The same tones for the card thumbnail, with the glyphs IconAlert uses. */
export const PROTOTYPE_ERROR_TONE_AVATAR: Record<
  PrototypeErrorTone,
  { iconName: IconName; severity: AvatarIconSeverity }
> = {
  neutral: { iconName: IconName.Info, severity: AvatarIconSeverity.Neutral },
  amber: { iconName: IconName.Danger, severity: AvatarIconSeverity.Warning },
  red: { iconName: IconName.Error, severity: AvatarIconSeverity.Danger },
};
