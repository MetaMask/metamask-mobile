import React from 'react';
import { render, screen } from '@testing-library/react-native';
import type { Position } from '@metamask/perps-controller';
import { ConfirmationLaunchSource } from '../../../Views/confirmations/components/confirm/confirm-component';
import {
  getConfirmationsHeaderOptions,
  PerpsAdjustMarginRouter,
  shouldRenderPerpsConfirmationLoader,
} from './index';

const mockUseRoute = jest.fn();
const mockGoBack = jest.fn();
const mockCanGoBack = jest.fn(() => true);

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => mockUseRoute(),
  useNavigation: () => ({ goBack: mockGoBack, canGoBack: mockCanGoBack }),
}));

jest.mock('../components/PerpsAdjustMarginBottomSheet', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return ({
    position,
    initialMode,
  }: {
    position: Position;
    initialMode: 'add' | 'remove';
  }) =>
    ReactActual.createElement(View, {
      testID: 'adjust-margin-bottom-sheet',
      accessibilityLabel: `${position.symbol}-${initialMode}`,
    });
});

describe('getConfirmationsHeaderOptions', () => {
  it('returns push-style options without modal presentation when showPerpsHeader is false', () => {
    const options = getConfirmationsHeaderOptions({
      showPerpsHeader: false,
    });

    expect(options.headerShown).toBe(false);
    expect(options.headerBackVisible).toBe(false);
    expect(options).not.toHaveProperty('presentation');
    expect(options.contentStyle).toBeUndefined();
  });

  it('returns header-visible options when showPerpsHeader is true', () => {
    const options = getConfirmationsHeaderOptions({
      showPerpsHeader: true,
    });

    expect(options.headerShown).toBe(true);
    expect(options.headerBackVisible).toBe(false);
    expect(options).not.toHaveProperty('presentation');
  });

  it('uses transparent modal presentation for the bottom-sheet treatment', () => {
    const options = getConfirmationsHeaderOptions({
      useBottomSheet: true,
      showPerpsHeader: false,
    });

    expect(options).toEqual(
      expect.objectContaining({
        presentation: 'transparentModal',
        headerShown: false,
        animation: 'none',
        contentStyle: { backgroundColor: 'transparent' },
      }),
    );
  });

  it('covers the adjust-margin sheet with the screen background', () => {
    const screenBackground = 'screen-background';
    const options = getConfirmationsHeaderOptions(
      { launchedFrom: ConfirmationLaunchSource.PerpsAdjustMargin },
      screenBackground,
    );

    expect(options.presentation).toBe('fullScreenModal');
    expect(options.headerTransparent).toBe(false);
    expect(options.scrollEdgeEffects).toEqual({ top: 'hidden' });
    expect(options.headerShown).toBe(true);
    expect(options.contentStyle).toEqual({
      backgroundColor: screenBackground,
    });
    expect(options.headerStyle).toEqual({ backgroundColor: screenBackground });
  });

  it('defaults to showing perps header when no params provided', () => {
    const options = getConfirmationsHeaderOptions();

    expect(options.headerShown).toBe(true);
  });
});

describe('shouldRenderPerpsConfirmationLoader', () => {
  it('renders the existing confirmation loader while a sheet approval is pending', () => {
    expect(shouldRenderPerpsConfirmationLoader(true, undefined)).toBe(true);
  });

  it('does not render the loader after the sheet approval attaches', () => {
    expect(shouldRenderPerpsConfirmationLoader(true, {})).toBe(false);
  });

  it('does not render the loader for non-sheet confirmations', () => {
    expect(shouldRenderPerpsConfirmationLoader(false, undefined)).toBe(false);
  });
});

describe('PerpsAdjustMarginRouter', () => {
  const position = { symbol: 'ETH' } as Position;

  beforeEach(() => {
    jest.clearAllMocks();
    mockGoBack.mockReset();
    mockCanGoBack.mockReturnValue(true);
  });

  it('renders the bottom sheet with the route position and mode', () => {
    mockUseRoute.mockReturnValue({
      params: { position, mode: 'remove', enableHaptics: true },
    });

    render(React.createElement(PerpsAdjustMarginRouter));

    expect(screen.getByTestId('adjust-margin-bottom-sheet')).toHaveProp(
      'accessibilityLabel',
      'ETH-remove',
    );
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it.each([{ mode: 'add' as const }, { position }])(
    'renders nothing and goes back when route params are incomplete',
    (params) => {
      mockUseRoute.mockReturnValue({ params });

      render(React.createElement(PerpsAdjustMarginRouter));

      expect(
        screen.queryByTestId('adjust-margin-bottom-sheet'),
      ).not.toBeOnTheScreen();
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    },
  );
});
