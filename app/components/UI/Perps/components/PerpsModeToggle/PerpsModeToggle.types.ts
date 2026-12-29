import type { PerpsMode } from '@metamask/perps-controller';

export interface PerpsModeToggleProps {
  /**
   * Currently active mode. The pill shows this mode.
   */
  mode: PerpsMode;

  /**
   * Called with the opposite mode when the pill is pressed.
   *
   * Return `false` when the mode was **not** applied (e.g. the one-time Lite/Pro
   * chooser opened instead). The toggle only emits analytics when the result is
   * not `false`, so a dismissed chooser is not counted as a mode switch.
   */
  onChange?: (mode: PerpsMode) => boolean | void | Promise<boolean | void>;

  /**
   * Entry point the toggle is rendered from (e.g. market header). Emitted as
   * the `source` property on the Perps UI interaction event so we can
   * attribute mode switches to their origin. Expected to be a value from
   * `PERPS_EVENT_VALUE.SOURCE`.
   */
  source?: string;

  /**
   * When true, fires the medium TabChange haptic once a mode switch is
   * applied. Defaults off for callers that do not opt into mode feedback.
   */
  enableHaptics?: boolean;

  /** Draws the pill in a glass header capsule. */
  isCapsule?: boolean;
}
