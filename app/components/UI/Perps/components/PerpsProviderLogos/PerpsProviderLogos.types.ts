import type { PerpsProviderLogoId } from '../../hooks/usePerpsProviderLogoIds';

export type { PerpsProviderLogoId };

interface PerpsProviderLogosBaseProps {
  /** Providers to draw, in left-to-right order. An empty list renders nothing. */
  providerIds: readonly PerpsProviderLogoId[];
  /**
   * Hide the logos from screen readers when the surrounding row already
   * announces the exchange names (for example the exchange filter rows).
   * Default `false`.
   */
  isDecorative?: boolean;
  testID?: string;
  /** Additional Tailwind classes for the logo row. */
  className?: string;
}

/** Default: squared marks with a hairline border at `size`. */
export interface PerpsProviderLogosMarkProps
  extends PerpsProviderLogosBaseProps {
  appearance?: 'mark';
  /**
   * Logo size in pixels. Mapped to the nearest AvatarNetwork size.
   * The available-balance row uses PERPS_AVAILABLE_BALANCE_LOGO_SIZE.
   */
  size?: number;
}

/**
 * The design system BadgeNetwork used for the token-row venue badge
 * (16px, 6px radius, 1px background-default ring). Its size is fixed, so
 * `size` is not accepted.
 */
export interface PerpsProviderLogosBadgeProps
  extends PerpsProviderLogosBaseProps {
  appearance: 'badge';
  size?: never;
}

export type PerpsProviderLogosProps =
  | PerpsProviderLogosMarkProps
  | PerpsProviderLogosBadgeProps;
