import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import VbaSplashAdapter from './VbaSplashAdapter';
import { VbaSplashSelectorsIDs } from '../VbaSplash.testIds';
import { openAsOnlyOnboardingRoute } from '../hooks/useVbaOnboardingRouting';
import { VbaOnboardingRoutes } from '../routes';
import { endVbaCufJourney } from '../vbaCufTrace';
import { VBA_CUF_END_REASON } from '../vbaCufTags';

const mockGoBack = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack }),
  useIsFocused: () => true,
}));

jest.mock('../hooks/useVbaOnboardingRouting', () => ({
  openAsOnlyOnboardingRoute: jest.fn(),
}));
jest.mock('../vbaCufTrace', () => ({ endVbaCufJourney: jest.fn() }));
jest.mock('../../../../Money/hooks/useReduceMotion', () => ({
  useReduceMotion: () => false,
  useReduceMotionState: () => false,
}));

describe('VbaSplashAdapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the splash copy and actions', () => {
    const { getByTestId, getByText } = renderWithProvider(<VbaSplashAdapter />);

    expect(getByText('Bank transfers')).toBeOnTheScreen();
    expect(getByText('are here')).toBeOnTheScreen();
    expect(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON)).toBeOnTheScreen();
    expect(getByTestId(VbaSplashSelectorsIDs.DISMISS_BUTTON)).toBeOnTheScreen();
  });

  it('does not mark the splash seen when it is shown', () => {
    const { store } = renderWithProvider(<VbaSplashAdapter />);

    expect(store.getState().user.vbaSplashSeen).toBe(false);
  });

  it('opens vendor terms on Get started without marking the splash seen', () => {
    const { getByTestId, store } = renderWithProvider(<VbaSplashAdapter />);

    fireEvent.press(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON));

    expect(openAsOnlyOnboardingRoute).toHaveBeenCalledWith(
      expect.anything(),
      VbaOnboardingRoutes.VENDOR_TERMS,
    );
    expect(store.getState().user.vbaSplashSeen).toBe(false);
  });

  it('ends the journey and goes back on Not now without marking the splash seen', () => {
    const { getByTestId, store } = renderWithProvider(<VbaSplashAdapter />);

    fireEvent.press(getByTestId(VbaSplashSelectorsIDs.DISMISS_BUTTON));

    expect(endVbaCufJourney).toHaveBeenCalledWith(
      false,
      VBA_CUF_END_REASON.BAILED,
    );
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(openAsOnlyOnboardingRoute).not.toHaveBeenCalled();
    expect(store.getState().user.vbaSplashSeen).toBe(false);
  });
});
