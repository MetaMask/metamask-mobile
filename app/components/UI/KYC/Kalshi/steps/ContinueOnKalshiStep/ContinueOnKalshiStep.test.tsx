import React from 'react';
import { Linking } from 'react-native';
import type { ReactTestRendererNode } from 'react-test-renderer';
import { act, fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import Logger from '../../../../../../util/Logger';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
import ContinueOnKalshiStep from './ContinueOnKalshiStep';

jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

const render = (onBack = jest.fn()) => ({
  onBack,
  ...renderWithProvider(<ContinueOnKalshiStep onBack={onBack} />),
});

const collectText = (
  node: ReactTestRendererNode | ReactTestRendererNode[] | null,
): string[] => {
  if (node === null) {
    return [];
  }
  if (typeof node === 'string') {
    return [node];
  }
  if (Array.isArray(node)) {
    return node.flatMap(collectText);
  }
  return (node.children ?? []).flatMap(collectText);
};

describe('ContinueOnKalshiStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends the user to Kalshi and offers nothing else', () => {
    const screen = render();

    expect(collectText(screen.toJSON())).toMatchInlineSnapshot(`
      [
        "Finish setting up on Kalshi",
        "Your Kalshi account isn’t fully set up yet. Finish signing up and verifying your identity on Kalshi, then come back to link it to MetaMask.",
        "Continue on Kalshi",
      ]
    `);
    expect(screen.queryByTestId(KalshiOnboardingTestIds.SECONDARY)).toBeNull();
    expect(screen.queryByTestId(KalshiOnboardingTestIds.TERTIARY)).toBeNull();
  });

  it('opens Kalshi from Continue on Kalshi', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const screen = render();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

    expect(openURL).toHaveBeenCalledWith('https://kalshi.com');
  });

  it('logs a failure to open Kalshi instead of throwing', async () => {
    const failure = new Error('no browser');
    jest.spyOn(Linking, 'openURL').mockRejectedValue(failure);
    const screen = render();

    await act(async () => {
      fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
    });

    expect(Logger.error).toHaveBeenCalledWith(failure, {
      tags: { feature: 'kalshi-kyc' },
    });
  });

  it('leaves the flow from Back', () => {
    const screen = render();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));

    expect(screen.onBack).toHaveBeenCalledTimes(1);
  });
});
