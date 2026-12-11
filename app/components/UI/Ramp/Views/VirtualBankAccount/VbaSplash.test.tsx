import React from 'react';
import {
  fireEvent,
  render,
  type RenderResult,
} from '@testing-library/react-native';
import VbaSplash from './VbaSplash';
import { VbaSplashSelectorsIDs } from './VbaSplash.testIds';
import { VBA_SPLASH_THEME } from './vbaSplashTheme';
import { strings } from '../../../../../../locales/i18n';
import { useReduceMotionState } from '../../../Money/hooks/useReduceMotion';

jest.mock('../../../Money/hooks/useReduceMotion');
jest.mock('../../../Money/components/VbaModuleAnimation', () => {
  const { View } = jest.requireActual('react-native');
  const ReactActual = jest.requireActual('react');
  const MockAnimation = (props: Record<string, unknown>): React.ReactElement =>
    ReactActual.createElement(View, {
      testID: 'mock-vba-module-animation',
      ...props,
    });
  return { __esModule: true, default: MockAnimation };
});

const mockUseReduceMotionState = jest.mocked(useReduceMotionState);

const TITLE_LINES: string[] = strings(
  'virtual_bank_account.splash.title',
).split('\n');

const renderSplash = (
  props: Partial<React.ComponentProps<typeof VbaSplash>>,
): RenderResult =>
  render(
    <VbaSplash onGetStarted={jest.fn()} onNotNow={jest.fn()} {...props} />,
  );

describe('VbaSplash', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseReduceMotionState.mockReturnValue(false);
  });

  it.each(TITLE_LINES)('renders the title line "%s"', (line) => {
    const { getByText } = renderSplash({});

    expect(getByText(line)).toBeOnTheScreen();
  });

  it.each([
    VbaSplashSelectorsIDs.DESCRIPTION,
    VbaSplashSelectorsIDs.CTA_BUTTON,
    VbaSplashSelectorsIDs.DISMISS_BUTTON,
  ])('renders %s', (testID) => {
    const { getByTestId } = renderSplash({});

    expect(getByTestId(testID)).toBeOnTheScreen();
  });

  it('reads the title as one sentence for assistive tech', () => {
    const { getByTestId } = renderSplash({});

    expect(getByTestId(VbaSplashSelectorsIDs.TITLE)).toHaveProp(
      'accessibilityLabel',
      TITLE_LINES.join(' '),
    );
  });

  it.each(TITLE_LINES)(
    'sets the title line "%s" at 45/45 with no padding, margin, or tracking',
    (line) => {
      const { getByText } = renderSplash({});

      expect(getByText(line)).toHaveStyle({
        fontSize: 45,
        lineHeight: 45,
        paddingTop: 0,
        paddingBottom: 0,
        marginBottom: 0,
        letterSpacing: 0,
      });
    },
  );

  it('fills the Get started pill with the design color', () => {
    const { getByTestId } = renderSplash({});

    expect(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON)).toHaveStyle({
      backgroundColor: VBA_SPLASH_THEME.buttonBackground,
    });
  });

  it('colors the Not now label with the design secondary color', () => {
    const { getByText } = renderSplash({});

    expect(
      getByText(strings('virtual_bank_account.splash.dismiss')),
    ).toHaveStyle({ color: VBA_SPLASH_THEME.secondaryText });
  });

  it('calls onGetStarted when Get started is pressed', () => {
    const onGetStarted = jest.fn();
    const { getByTestId } = renderSplash({ onGetStarted });

    fireEvent.press(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON));

    expect(onGetStarted).toHaveBeenCalledTimes(1);
  });

  it('calls onNotNow when Not now is pressed', () => {
    const onNotNow = jest.fn();
    const { getByTestId } = renderSplash({ onNotNow });

    fireEvent.press(getByTestId(VbaSplashSelectorsIDs.DISMISS_BUTTON));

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

  it('renders the title when Reduce Motion is on', () => {
    mockUseReduceMotionState.mockReturnValue(true);

    const { getByTestId } = renderSplash({});

    expect(getByTestId(VbaSplashSelectorsIDs.TITLE)).toBeOnTheScreen();
  });

  it('sets collapsable: false on Get started to prevent Android Fabric re-parenting crash', () => {
    const { getByTestId } = renderSplash({});

    // The ButtonBase from MMDS wraps its children in a Box with contentWrapperProps.
    // Find the wrapper by walking up from the button and checking its props.
    const button = getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON);
    const contentWrapper = button.findAllByProps({ collapsable: false });

    expect(contentWrapper.length).toBeGreaterThan(0);
  });
});
