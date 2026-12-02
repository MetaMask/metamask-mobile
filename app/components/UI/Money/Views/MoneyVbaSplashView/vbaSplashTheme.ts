/**
 * PROTOTYPE: colour themes for the VBA splash screen.
 * Switch the whole screen between brand purple and orange by changing
 * `ACTIVE_VBA_SPLASH_THEME` below.
 */
export interface VbaSplashTheme {
  /** Top and bottom of the background gradient. */
  backgroundTop: string;
  backgroundBottom: string;
  /** Optional middle stop, for a three-stop gradient. */
  backgroundMid?: string;
  /** Stop positions (0-1), one per colour used. */
  backgroundLocations?: number[];
  title: string;
  body: string;
  buttonBackground: string;
  buttonText: string;
  secondaryText: string;
  /** Status bar icons: dark on a light top, light on a dark top. */
  statusBar: 'light-content' | 'dark-content';
}

export const VBA_SPLASH_THEMES = {
  purple: {
    backgroundTop: '#350B57',
    backgroundBottom: '#4A1478',
    title: '#E3C3FC',
    body: '#E3C3FC',
    buttonBackground: '#C37BF7',
    buttonText: '#350B57',
    secondaryText: '#E3C3FC',
    statusBar: 'light-content',
  },
  // Dark brown on top (peach title/body), to brand orange at the bottom
  // (dark button / "Not now" for contrast).
  orange: {
    backgroundTop: '#5E1D0B',
    backgroundBottom: '#EE6A33',
    title: '#F4AA87',
    body: '#F4AA87',
    buttonBackground: '#5E1D0B',
    buttonText: '#F4AA87',
    secondaryText: '#5E1D0B',
    statusBar: 'light-content',
  },
} satisfies Record<string, VbaSplashTheme>;

/** Change to 'orange' to switch the splash colours. */
export const ACTIVE_VBA_SPLASH_THEME: keyof typeof VBA_SPLASH_THEMES = 'orange';
