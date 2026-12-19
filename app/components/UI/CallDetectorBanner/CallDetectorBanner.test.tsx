import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import CallDetectorBanner, { CALL_DETECTOR_BANNER_TEST_ID } from './';
import { setIsOnPhoneCall } from './callState';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 47, bottom: 0, left: 0, right: 0 }),
}));

describe('CallDetectorBanner', () => {
  afterEach(() => {
    act(() => setIsOnPhoneCall(false));
    jest.restoreAllMocks();
  });

  it('renders nothing when there is no active call', () => {
    render(<CallDetectorBanner />);

    expect(screen.queryByTestId(CALL_DETECTOR_BANNER_TEST_ID)).toBeNull();
  });

  it('shows the warning when a call starts', () => {
    render(<CallDetectorBanner />);

    act(() => setIsOnPhoneCall(true));

    expect(screen.getByTestId(CALL_DETECTOR_BANNER_TEST_ID)).toBeOnTheScreen();
    expect(screen.getByText('MetaMask is not calling you')).toBeOnTheScreen();
  });

  it('hides the warning when the call ends', () => {
    act(() => setIsOnPhoneCall(true));
    render(<CallDetectorBanner />);

    act(() => setIsOnPhoneCall(false));

    expect(screen.queryByTestId(CALL_DETECTOR_BANNER_TEST_ID)).toBeNull();
  });

  it('announces the warning to screen readers', () => {
    const announceSpy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(jest.fn());
    render(<CallDetectorBanner />);

    act(() => setIsOnPhoneCall(true));

    expect(announceSpy).toHaveBeenCalledWith(
      expect.stringContaining('MetaMask is not calling you'),
    );
  });
});
