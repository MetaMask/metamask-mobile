import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { KalshiOnboardingTestIds } from '../KalshiOnboarding.testIds';
import {
  getKalshiRejectedScreenContent,
  getKalshiRetryScreenContent,
  type KalshiStatusScreenContent,
} from '../kalshiStatusScreenContent';
import KalshiStatusScreen from './KalshiStatusScreen';

jest.mock(
  '../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardHeroAnimation',
  () => ({
    __esModule: true,
    default: () => null,
  }),
);

const render = (content: KalshiStatusScreenContent, withSecondary = true) => {
  const onPrimary = jest.fn();
  const onSecondary = jest.fn();
  const onBack = jest.fn();
  const screen = renderWithProvider(
    <KalshiStatusScreen
      content={content}
      onPrimary={onPrimary}
      onSecondary={withSecondary ? onSecondary : undefined}
      onBack={onBack}
    />,
  );
  return { ...screen, onPrimary, onSecondary, onBack };
};

type RenderedNode = ReturnType<ReturnType<typeof render>['toJSON']> | string;

const visibleText = (screen: ReturnType<typeof render>): string[] => {
  const collect = (node: RenderedNode): string[] => {
    if (node === null) {
      return [];
    }
    if (typeof node === 'string') {
      return [node];
    }
    if (Array.isArray(node)) {
      return node.flatMap(collect);
    }
    return (node.children ?? []).flatMap(collect);
  };
  return collect(screen.toJSON());
};

describe('KalshiStatusScreen', () => {
  it('renders the final rejected screen with Got it and no secondary button', () => {
    const screen = render(getKalshiRejectedScreenContent(), false);

    expect(visibleText(screen)).toMatchInlineSnapshot(`
[
  "We can’t verify your identity",
  "You can’t use this feature right now.",
  "Got it",
]
`);
    expect(
      screen.getByRole('header', { name: 'We can’t verify your identity' }),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(KalshiOnboardingTestIds.SECONDARY)).toBeNull();
    expect(screen.getByTestId(KalshiOnboardingTestIds.HERO)).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
    expect(screen.onPrimary).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));
    expect(screen.onBack).toHaveBeenCalledTimes(1);
  });

  it('renders a single-group retry screen with Continue and Not now, without rows', () => {
    const screen = render(getKalshiRetryScreenContent(['selfie_required']));

    expect(visibleText(screen)).toMatchInlineSnapshot(`
[
  "One more step to verify",
  "Take a quick selfie to finish verifying.",
  "Continue",
  "Not now",
]
`);
    expect(screen.queryByTestId(KalshiOnboardingTestIds.LIST)).toBeNull();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
    expect(screen.onPrimary).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.SECONDARY));
    expect(screen.onSecondary).toHaveBeenCalledTimes(1);
  });

  it('renders one row per thing to redo on the list screen', () => {
    const screen = render(
      getKalshiRetryScreenContent(['document_resubmit', 'invalid_address']),
    );

    expect(visibleText(screen)).toMatchInlineSnapshot(`
[
  "Let’s fix a few things",
  "Kalshi needs these before you can finish verifying.",
  "ID and selfie",
  "Retake the photo of your ID and your selfie to finish verifying.",
  "Home address",
  "Check your home address and enter it again. PO boxes aren’t accepted.",
  "Continue",
  "Not now",
]
`);
    expect(screen.getByTestId(KalshiOnboardingTestIds.LIST)).toBeOnTheScreen();
    expect(
      screen.getByTestId(`${KalshiOnboardingTestIds.LIST_ITEM}-identity`),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(`${KalshiOnboardingTestIds.LIST_ITEM}-address`),
    ).toBeOnTheScreen();
  });
});
