import React from 'react';
import { Alert } from 'react-native';
import type { ReactTestRendererNode } from 'react-test-renderer';
import { fireEvent } from '@testing-library/react-native';
import { useOpenLink } from '#app/platform/links';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { pressKycLink } from '../../kycLinkTestUtils';
import { KalshiOnboardingTestIds } from '../KalshiOnboarding.testIds';
import ContinueOnKalshi from './ContinueOnKalshi';

jest.mock('#app/platform/links', () => ({ useOpenLink: jest.fn() }));
const openLink: jest.MockedFunction<
  ReturnType<typeof useOpenLink>['openLink']
> = jest.fn();

const render = (onBack = jest.fn()) => ({
  onBack,
  ...renderWithProvider(<ContinueOnKalshi onBack={onBack} />),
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

describe('ContinueOnKalshi', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useOpenLink).mockReturnValue({ openLink, isOpening: false });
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

  it('requests a browser sheet with an in-app WebView fallback for Kalshi', async () => {
    openLink.mockResolvedValueOnce({ status: 'opened', mode: 'webview' });
    const screen = render();

    await pressKycLink(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

    expect(openLink).toHaveBeenCalledWith('https://kalshi.com', {
      mode: 'sheet',
      fallback: 'webview',
      logContext: 'kyc',
    });
    expect(screen.onBack).not.toHaveBeenCalled();
  });

  it.each([
    { status: 'failed', error: new Error('no browser') },
    { status: 'rejected', reason: 'invalid-url' },
  ] as const)(
    'alerts without leaving onboarding when opening is $status',
    async (result) => {
      openLink.mockResolvedValueOnce(result);
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation();
      const screen = render();

      await pressKycLink(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(screen.onBack).not.toHaveBeenCalled();
    },
  );

  it('does not alert or retry when the platform reports an in-flight link', async () => {
    openLink.mockResolvedValueOnce({ status: 'rejected', reason: 'in-flight' });
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation();
    const screen = render();

    await pressKycLink(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));

    expect(openLink).toHaveBeenCalledTimes(1);
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('leaves the flow from Back', () => {
    const screen = render();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));

    expect(screen.onBack).toHaveBeenCalledTimes(1);
  });
});
