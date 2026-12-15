import type {
  PERPS_EVENT_VALUE,
  PerpsProviderType,
} from '@metamask/perps-controller';

export interface PerpsBalanceBottomSheetProps {
  /** Whether the bottom sheet is visible. */
  isVisible: boolean;
  /** Callback invoked when the sheet is dismissed (swipe, backdrop tap, or close button). */
  onClose: () => void;
  /** Analytics location of the button that opened the sheet. */
  buttonLocation: (typeof PERPS_EVENT_VALUE.BUTTON_LOCATION)[keyof typeof PERPS_EVENT_VALUE.BUTTON_LOCATION];
  /**
   * Venue whose cross margin is shown when several venues are aggregated
   * (default: the venue orders route to). The Pro market passes its venue.
   */
  providerId?: PerpsProviderType;
  /** Optional testID override for the root BottomSheet. */
  testID?: string;
}
