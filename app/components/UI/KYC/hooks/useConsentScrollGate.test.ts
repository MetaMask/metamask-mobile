import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { useConsentScrollGate } from './useConsentScrollGate';

const layoutEvent = (y: number, height = 0) =>
  ({
    nativeEvent: { layout: { x: 0, y, width: 300, height } },
  }) as LayoutChangeEvent;

const scrollEvent = (offsetY: number) =>
  ({
    nativeEvent: { contentOffset: { x: 0, y: offsetY } },
  }) as NativeSyntheticEvent<NativeScrollEvent>;

describe('useConsentScrollGate', () => {
  it('asks the user to scroll before anything is measured', () => {
    const { result } = renderHook(() => useConsentScrollGate(false));

    expect(result.current.isConsentRowInView).toBe(false);
    expect(result.current.ctaLabel).toBe('Scroll to continue');
  });

  it('keeps asking to scroll while the consent row is below the viewport', () => {
    const { result } = renderHook(() => useConsentScrollGate(false));

    act(() => {
      result.current.scrollViewProps.onLayout(layoutEvent(0, 200));
      result.current.consentRowProps.onLayout(layoutEvent(800, 80));
      result.current.scrollViewProps.onScroll(scrollEvent(0));
    });

    expect(result.current.isConsentRowInView).toBe(false);
    expect(result.current.ctaLabel).toBe('Scroll to continue');
  });

  it('asks to agree once the checkbox has scrolled into view', () => {
    const { result } = renderHook(() => useConsentScrollGate(false));

    act(() => {
      result.current.scrollViewProps.onLayout(layoutEvent(0, 200));
      result.current.consentRowProps.onLayout(layoutEvent(800, 80));
      result.current.scrollViewProps.onScroll(scrollEvent(700));
    });

    expect(result.current.isConsentRowInView).toBe(true);
    expect(result.current.ctaLabel).toBe('Agree to consent above');
  });

  it('waits for the whole checkbox before counting the row as seen', () => {
    const { result } = renderHook(() => useConsentScrollGate(false));

    act(() => {
      result.current.scrollViewProps.onLayout(layoutEvent(0, 200));
      result.current.consentRowProps.onLayout(layoutEvent(800, 80));
      // The row starts at 800; its checkbox ends at 824 and the viewport at 823.
      result.current.scrollViewProps.onScroll(scrollEvent(623));
    });

    expect(result.current.isConsentRowInView).toBe(false);

    act(() => {
      result.current.scrollViewProps.onScroll(scrollEvent(624));
    });

    expect(result.current.isConsentRowInView).toBe(true);
  });

  it('does not count the row as seen before the viewport is measured', () => {
    const { result } = renderHook(() => useConsentScrollGate(false));

    act(() => {
      result.current.consentRowProps.onLayout(layoutEvent(0, 80));
      result.current.scrollViewProps.onScroll(scrollEvent(1000));
    });

    expect(result.current.isConsentRowInView).toBe(false);
  });

  it('confirms the action once the user has consented, scrolled or not', () => {
    const { result } = renderHook(() => useConsentScrollGate(true));

    expect(result.current.ctaLabel).toBe('Agree and continue');
  });

  it('follows the consent when it changes', () => {
    const { result, rerender } = renderHook(
      ({ hasConsent }) => useConsentScrollGate(hasConsent),
      { initialProps: { hasConsent: false } },
    );

    rerender({ hasConsent: true });

    expect(result.current.ctaLabel).toBe('Agree and continue');
  });

  it('keeps the same handlers across renders', () => {
    const { result, rerender } = renderHook(
      ({ hasConsent }) => useConsentScrollGate(hasConsent),
      { initialProps: { hasConsent: false } },
    );
    const { scrollViewProps, consentRowProps } = result.current;

    rerender({ hasConsent: true });

    expect(result.current.scrollViewProps).toStrictEqual(scrollViewProps);
    expect(result.current.consentRowProps).toStrictEqual(consentRowProps);
  });
});
