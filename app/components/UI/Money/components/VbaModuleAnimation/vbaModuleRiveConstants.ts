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

/** Intro length: 90 frames at 60 fps. */
export const VBA_MODULE_INTRO_DURATION_MS = 1500;

/**
 * Extra time added after the Intro before the banner hands over to the tilt
 * artboard. The Nitro runtime has no completion callback, so the hand-over is
 * a bounded timer.
 */
export const VBA_MODULE_INTRO_HANDOVER_MARGIN_MS = 150;

/** Both artboards are 658 x 370. */
export const VBA_MODULE_ASPECT_RATIO = 658 / 370;
