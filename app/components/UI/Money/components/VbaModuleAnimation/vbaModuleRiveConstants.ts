/**
 * Runtime-facing names inside `vbas_module_v1.riv` (Figma "VBAs module").
 * These MUST match the names authored in the file. A designer-side rename only
 * surfaces on a device, through `onError`, so update them here if it changes.
 */

/** Standalone one-shot entrance, used by the splash. */
export const VBA_MODULE_ARTBOARD_INTRO = 'Intro';

/**
 * Banner artboard. It plays the entrance by itself when its state machine
 * starts, then eases into the live device-tilt pose.
 */
export const VBA_MODULE_ARTBOARD_PARALLAX = 'ParallaxInteraction';

/** Both artboards use the file's default state machine name. */
export const VBA_MODULE_STATE_MACHINE = 'State Machine 1';

/** View model trigger on the `Intro` artboard that plays the entrance. */
export const VBA_MODULE_TRIGGER_INTRO = 'intro';

/** Default view model of the `Intro` artboard, which owns the `intro` trigger. */
export const VBA_MODULE_VIEW_MODEL_INTRO = 'Intro';

/**
 * Time between starting the state machine and showing the view. The state
 * machine needs a few frames to leave its design-time pose, which is the
 * finished pose, so showing the view earlier flashes the end of the entrance.
 */
export const VBA_MODULE_INTRO_REVEAL_DELAY_MS = 50;

/** Both artboards are 728 x 516. */
export const VBA_MODULE_ARTBOARD_WIDTH = 728;
export const VBA_MODULE_ARTBOARD_HEIGHT = 516;
export const VBA_MODULE_ASPECT_RATIO =
  VBA_MODULE_ARTBOARD_WIDTH / VBA_MODULE_ARTBOARD_HEIGHT;
