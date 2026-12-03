import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import VbaSplashAdapter from './VbaSplashAdapter';
import { VbaSplashSelectorsIDs } from '../VbaSplash.testIds';
import { openAsOnlyOnboardingRoute } from '../hooks/useVbaOnboardingRouting';
import { VbaOnboardingRoutes } from '../routes';
import { endVbaCufJourney } from '../vbaCufTrace';
import { VBA_CUF_END_REASON } from '../vbaCufTags';
import { strings } from '../../../../../../../locales/i18n';

const mockGoBack = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: (): { goBack: jest.Mock } => ({ goBack: mockGoBack }),
  useIsFocused: (): boolean => true,
}));

jest.mock('../hooks/useVbaOnboardingRouting', () => ({
  openAsOnlyOnboardingRoute: jest.fn(),
}));
jest.mock('../vbaCufTrace', () => ({ endVbaCufJourney: jest.fn() }));
jest.mock('../../../../Money/hooks/useReduceMotion', () => ({
  useReduceMotion: (): boolean => false,
  useReduceMotionState: (): boolean => false,
}));

describe('VbaSplashAdapter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the splash', () => {
    const { getByTestId } = renderWithProvider(<VbaSplashAdapter />);

    expect(getByTestId(VbaSplashSelectorsIDs.CONTAINER)).toBeOnTheScreen();
  });

  it('renders the splash title from the locale string', () => {
    const { getByTestId } = renderWithProvider(<VbaSplashAdapter />);

    expect(getByTestId(VbaSplashSelectorsIDs.TITLE)).toHaveProp(
      'accessibilityLabel',
      strings('virtual_bank_account.splash.title').split('\n').join(' '),
    );
  });

  it('does not mark the splash seen when it is shown', () => {
    const { store } = renderWithProvider(<VbaSplashAdapter />);

    expect(store.getState().user.vbaSplashSeen).toBe(false);
  });

  it('opens vendor terms on Get started', () => {
    const { getByTestId } = renderWithProvider(<VbaSplashAdapter />);

    fireEvent.press(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON));

    expect(openAsOnlyOnboardingRoute).toHaveBeenCalledWith(
      expect.anything(),
      VbaOnboardingRoutes.VENDOR_TERMS,
    );
  });

  it('leaves the splash unseen on Get started', () => {
    const { getByTestId, store } = renderWithProvider(<VbaSplashAdapter />);

    fireEvent.press(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON));

    expect(store.getState().user.vbaSplashSeen).toBe(false);
  });

  it('ends the journey as bailed on Not now', () => {
    const { getByTestId } = renderWithProvider(<VbaSplashAdapter />);

    fireEvent.press(getByTestId(VbaSplashSelectorsIDs.DISMISS_BUTTON));

    expect(endVbaCufJourney).toHaveBeenCalledWith(
      false,
      VBA_CUF_END_REASON.BAILED,
    );
  });

  it('goes back on Not now without opening an onboarding route', () => {
    const { getByTestId } = renderWithProvider(<VbaSplashAdapter />);

    fireEvent.press(getByTestId(VbaSplashSelectorsIDs.DISMISS_BUTTON));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(openAsOnlyOnboardingRoute).not.toHaveBeenCalled();
  });

  it('leaves the splash unseen on Not now', () => {
    const { getByTestId, store } = renderWithProvider(<VbaSplashAdapter />);

    fireEvent.press(getByTestId(VbaSplashSelectorsIDs.DISMISS_BUTTON));

    expect(store.getState().user.vbaSplashSeen).toBe(false);
  });
});
