/**
 * Colors of the first-time VBA splash, taken from the design preview (#41160).
 * The design uses off-palette browns and peaches that have no brand token, so
 * they live here as one reviewed set instead of being scattered through the
 * screen.
 */
/* eslint-disable @metamask/design-tokens/color-no-hex */
export const VBA_SPLASH_THEME = {
  /** Dark brown at the top, brand orange at the bottom. */
  backgroundTop: '#5E1D0B',
  backgroundBottom: '#EE6A33',
  /** Peach title and body. */
  title: '#F4AA87',
  body: '#F4AA87',
  /** Dark pill with peach text. */
  buttonBackground: '#5E1D0B',
  buttonText: '#F4AA87',
  /**
   * Not now. Deeper than the pill so 16px text keeps well over 4.5:1 contrast
   * on the orange end of the gradient (about 5.6:1 on #EE6A33). #5E1D0B gives
   * 4.07:1 there.
   */
  secondaryText: '#330E04',
} as const;
/* eslint-enable @metamask/design-tokens/color-no-hex */
