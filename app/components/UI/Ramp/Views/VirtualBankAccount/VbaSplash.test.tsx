import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import VbaSplash from './VbaSplash';
import { VbaSplashSelectorsIDs } from './VbaSplash.testIds';
import { VBA_SPLASH_THEME } from './vbaSplashTheme';
import { strings } from '../../../../../../locales/i18n';
import { useReduceMotionState } from '../../../Money/hooks/useReduceMotion';

jest.mock('../../../Money/hooks/useReduceMotion');
jest.mock('../../../Money/components/VbaModuleAnimation', () => {
  const { View } = jest.requireActual('react-native');
  const ReactActual = jest.requireActual('react');
  const MockAnimation = (props: Record<string, unknown>) =>
    ReactActual.createElement(View, {
      testID: 'mock-vba-module-animation',
      ...props,
    });
  return { __esModule: true, default: MockAnimation };
});

const mockUseReduceMotionState = jest.mocked(useReduceMotionState);

const renderSplash = (props: Partial<React.ComponentProps<typeof VbaSplash>>) =>
  render(
    <VbaSplash onGetStarted={jest.fn()} onNotNow={jest.fn()} {...props} />,
  );

describe('VbaSplash', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseReduceMotionState.mockReturnValue(false);
  });

  it('renders the title on two lines, the description and both actions', () => {
    const { getByText, getByTestId } = renderSplash({});

    expect(getByText('Bank transfers')).toBeOnTheScreen();
    expect(getByText('are here')).toBeOnTheScreen();
    expect(getByTestId(VbaSplashSelectorsIDs.DESCRIPTION)).toBeOnTheScreen();
    expect(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON)).toBeOnTheScreen();
    expect(getByTestId(VbaSplashSelectorsIDs.DISMISS_BUTTON)).toBeOnTheScreen();
  });

  it('reads the title as one sentence for assistive tech', () => {
    const { getByTestId } = renderSplash({});

    expect(getByTestId(VbaSplashSelectorsIDs.TITLE)).toHaveProp(
      'accessibilityLabel',
      'Bank transfers are here',
    );
  });

  it('uses the design colors for the pill and Not now', () => {
    const { getByTestId, getByText } = renderSplash({});

    expect(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON)).toHaveStyle({
      backgroundColor: VBA_SPLASH_THEME.buttonBackground,
    });
    expect(
      getByText(strings('virtual_bank_account.splash.dismiss')),
    ).toHaveStyle({ color: VBA_SPLASH_THEME.secondaryText });
  });

  it('calls onGetStarted and onNotNow from the buttons', () => {
    const onGetStarted = jest.fn();
    const onNotNow = jest.fn();
    const { getByTestId } = renderSplash({ onGetStarted, onNotNow });

    fireEvent.press(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON));
    fireEvent.press(getByTestId(VbaSplashSelectorsIDs.DISMISS_BUTTON));

    expect(onGetStarted).toHaveBeenCalledTimes(1);
    expect(onNotNow).toHaveBeenCalledTimes(1);
  });

  it('does not call onGetStarted while loading', () => {
    const onGetStarted = jest.fn();
    const { getByTestId } = renderSplash({ onGetStarted, isLoading: true });

    fireEvent.press(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON));

    expect(onGetStarted).not.toHaveBeenCalled();
  });

  it('shows a peach spinner on Get started while loading', () => {
    const { getByTestId } = renderSplash({ isLoading: true });

    expect(getByTestId(VbaSplashSelectorsIDs.CTA_SPINNER)).toHaveStyle({
      color: VBA_SPLASH_THEME.buttonText,
    });
  });

  it('shows no spinner when not loading', () => {
    const { queryByTestId } = renderSplash({});

    expect(
      queryByTestId(VbaSplashSelectorsIDs.CTA_SPINNER),
    ).not.toBeOnTheScreen();
  });

  it('renders the content when Reduce Motion is on', () => {
    mockUseReduceMotionState.mockReturnValue(true);

    const { getByText } = renderSplash({});

    expect(getByText('Bank transfers')).toBeOnTheScreen();
  });
});
