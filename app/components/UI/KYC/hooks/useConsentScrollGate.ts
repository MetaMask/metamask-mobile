import { useCallback, useState } from 'react';
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native';
import { strings } from '../../../../../locales/i18n';

/**
 * How much of the consent row must be on screen to count as seen: the
 * checkbox itself plus a little room, so the footer switches once the tick
 * target is visible rather than only when the whole sentence is.
 */
const CHECKBOX_VISIBLE_HEIGHT = 24;

/** Pace of scroll events, in milliseconds, the footer reacts at. */
const SCROLL_EVENT_THROTTLE = 16;

interface ConsentScrollGate {
  /**
   * Label for the page's CTA: asks the user to scroll until the consent row
   * is in view, then to tick it, then confirms.
   */
  ctaLabel: string;
  /** Whether the consent checkbox has scrolled into view. */
  isConsentRowInView: boolean;
  /** Spread onto the page's `ScrollView`. */
  scrollViewProps: {
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
    onLayout: (event: LayoutChangeEvent) => void;
    scrollEventThrottle: number;
  };
  /** Spread onto the row that holds the consent checkbox. */
  consentRowProps: {
    onLayout: (event: LayoutChangeEvent) => void;
  };
}

/**
 * Tracks whether the consent row of a terms page has scrolled into view, and
 * picks the CTA label that goes with it. Shared by the identity-verification
 * partner terms and the Kalshi terms, which gate their CTA the same way.
 *
 * @param hasConsent - Whether the user ticked the consent checkbox.
 * @returns The CTA label and the props that wire the scroll view and the
 * consent row to the tracking.
 */
export const useConsentScrollGate = (
  hasConsent: boolean,
): ConsentScrollGate => {
  const [consentRowY, setConsentRowY] = useState<number>();
  const [viewportHeight, setViewportHeight] = useState(0);
  const [scrollOffset, setScrollOffset] = useState(0);

  const handleViewportLayout = useCallback(
    (event: LayoutChangeEvent) =>
      setViewportHeight(event.nativeEvent.layout.height),
    [],
  );
  const handleConsentRowLayout = useCallback(
    (event: LayoutChangeEvent) => setConsentRowY(event.nativeEvent.layout.y),
    [],
  );
  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) =>
      setScrollOffset(event.nativeEvent.contentOffset.y),
    [],
  );

  const isConsentRowInView =
    consentRowY !== undefined &&
    viewportHeight > 0 &&
    consentRowY + CHECKBOX_VISIBLE_HEIGHT <= scrollOffset + viewportHeight;

  let ctaLabel = strings('kyc.partner_terms.scroll_to_continue_button');
  if (hasConsent) {
    ctaLabel = strings('kyc.partner_terms.button');
  } else if (isConsentRowInView) {
    ctaLabel = strings('kyc.partner_terms.agree_to_consent_above_button');
  }

  return {
    ctaLabel,
    isConsentRowInView,
    scrollViewProps: {
      onScroll: handleScroll,
      onLayout: handleViewportLayout,
      scrollEventThrottle: SCROLL_EVENT_THROTTLE,
    },
    consentRowProps: { onLayout: handleConsentRowLayout },
  };
};
