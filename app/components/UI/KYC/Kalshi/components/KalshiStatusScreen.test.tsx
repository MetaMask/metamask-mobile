import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { strings } from '../../../../../../locales/i18n';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { KalshiOnboardingTestIds } from '../KalshiOnboarding.testIds';
import {
  getKalshiRejectedScreenContent,
  getKalshiRetryScreenContent,
} from '../kalshiStatusScreenContent';
import KalshiStatusScreen from './KalshiStatusScreen';

jest.mock(
  '../../../Money/components/MoneyVbaHomeCard/MoneyVbaHomeCardHeroAnimation',
  () => ({
    __esModule: true,
    default: () => null,
  }),
);

describe('KalshiStatusScreen', () => {
  it('renders the final rejected screen with Got it and no secondary button', () => {
    const onPrimary = jest.fn();
    const onBack = jest.fn();
    const content = getKalshiRejectedScreenContent();
    const screen = renderWithProvider(
      <KalshiStatusScreen
        content={content}
        onPrimary={onPrimary}
        onBack={onBack}
      />,
    );

    expect(screen.getByText(strings(content.titleKey))).toBeOnTheScreen();
    expect(
      screen.getByRole('header', { name: strings(content.titleKey) }),
    ).toBeOnTheScreen();
    expect(screen.getByText(strings(content.bodyKey))).toBeOnTheScreen();
    expect(
      screen.getByText(strings(content.primaryLabelKey)),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(KalshiOnboardingTestIds.SECONDARY)).toBeNull();
    expect(screen.getByTestId(KalshiOnboardingTestIds.HERO)).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
    expect(onPrimary).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('renders a single-reason retry screen with primary and Not now actions', () => {
    const onPrimary = jest.fn();
    const onSecondary = jest.fn();
    const onBack = jest.fn();
    const content = getKalshiRetryScreenContent(['poa_required']);
    const screen = renderWithProvider(
      <KalshiStatusScreen
        content={content}
        onPrimary={onPrimary}
        onSecondary={onSecondary}
        onBack={onBack}
      />,
    );

    expect(screen.getByText(strings(content.titleKey))).toBeOnTheScreen();
    expect(screen.getByText(strings(content.bodyKey))).toBeOnTheScreen();
    expect(
      screen.getByText(strings(content.primaryLabelKey)),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings(content.secondaryLabelKey ?? '')),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.PRIMARY));
    expect(onPrimary).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.SECONDARY));
    expect(onSecondary).toHaveBeenCalledTimes(1);
  });

  it('renders the generic retry message for multi-reason retry screens', () => {
    const content = getKalshiRetryScreenContent([
      'document_resubmit',
      'invalid_phone',
    ]);
    const screen = renderWithProvider(
      <KalshiStatusScreen
        content={content}
        onPrimary={jest.fn()}
        onSecondary={jest.fn()}
        onBack={jest.fn()}
      />,
    );

    expect(screen.getByText(strings(content.titleKey))).toBeOnTheScreen();
    expect(screen.getByText(strings(content.bodyKey))).toBeOnTheScreen();
    expect(
      screen.getByText(strings(content.primaryLabelKey)),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings(content.secondaryLabelKey ?? '')),
    ).toBeOnTheScreen();
  });
});
