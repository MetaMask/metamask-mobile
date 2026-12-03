/**
 * Runtime-facing names inside `vbas_module_v1.riv` (Figma "VBAs module").
 * These MUST match the names authored in the file. A designer-side rename only
 * surfaces on a device, through `onError`, so update them here if it changes.
 */

/** One-shot entrance, used by both the banner and the splash. */
export const VBA_MODULE_ARTBOARD_INTRO = 'Intro';

/** Device-tilt artboard that continues from the Intro pose (banner only). */
export const VBA_MODULE_ARTBOARD_PARALLAX = 'ParallaxInteraction';

/** Both artboards use the file's default state machine name. */
export const VBA_MODULE_STATE_MACHINE = 'State Machine 1';

/** View model trigger on the `Intro` artboard that plays the entrance. */
export const VBA_MODULE_TRIGGER_INTRO = 'intro';

/** Default view model of the `Intro` artboard, which owns the `intro` trigger. */
export const VBA_MODULE_VIEW_MODEL_INTRO = 'Intro';

/** Intro length: 90 frames at 60 fps. */
export const VBA_MODULE_INTRO_DURATION_MS = 1500;

/**
 * Time between firing the trigger and showing the Intro view. The state
 * machine needs a few frames to leave its design-time pose, which is the
 * finished pose, so showing the view earlier flashes the end of the Intro.
 */
export const VBA_MODULE_INTRO_REVEAL_DELAY_MS = 50;

/**
 * Banner hand-over. The tilt view is mounted, given a few frames to draw, then
 * faded in over the Intro, which is removed once the fade has finished.
 */
export const VBA_MODULE_HANDOFF_SETTLE_MS = 100;
export const VBA_MODULE_HANDOFF_FADE_MS = 350;

/** Both artboards are 658 x 370. */
export const VBA_MODULE_ASPECT_RATIO = 658 / 370;
