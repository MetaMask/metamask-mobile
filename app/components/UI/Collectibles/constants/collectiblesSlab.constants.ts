/* eslint-disable @metamask/design-tokens/color-no-hex */
/** PSA slab proportions and motion tokens (GAC-167, reveal flip motion spec). */

export const SLAB_HEIGHT_TO_WIDTH_RATIO = 1.692;
export const SLAB_THICKNESS_TO_WIDTH_RATIO = 0.078;
export const SLAB_CORNER_RADIUS_TO_WIDTH_RATIO = 0.03;

export const SLAB_PERSPECTIVE = 1000;

export const SLAB_MIN_HEIGHT = 220;
export const SLAB_MAX_HEIGHT = 360;
export const SLAB_VIEWPORT_HEIGHT_RATIO = 0.43;
export const SLAB_MAX_WIDTH_TO_VIEWPORT = 1.25;

export const SLAB_INTERACTIVE_FLIP_DURATION_MS = 180;

export const SLAB_REVEAL_DURATION_MS = 800;
export const SLAB_REVEAL_OVERSHOOT_DEG = 6;
export const SLAB_REVEAL_START_DEG = -180;

export const SLAB_REVEAL_LAUNCH_EASING = [0.33, 0.6, 0.3, 1] as const;
export const SLAB_REVEAL_SETTLE_EASING = [0.4, 0, 0.2, 1] as const;

export const SLAB_CORNER_FACET_LENGTH_EXTRA_PT = 0.5;

export const slabEdgeGradientColors = [
  '#968EA8',
  '#645371',
  '#43374C',
  '#645371',
  '#968EA8',
] as const;

export const slabEdgeGradientLocations = [0, 0.12, 0.475, 0.525, 1] as const;
