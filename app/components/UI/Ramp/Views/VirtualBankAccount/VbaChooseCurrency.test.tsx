import React from 'react';
import { Platform } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import VbaChooseCurrency from './VbaChooseCurrency';
import { VbaChooseCurrencySelectorsIDs } from './VbaChooseCurrency.testIds';
import { openCompletedVbaAccount } from './hooks/useVbaOnboardingRouting';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';

jest.mock('../../../../../util/haptics', () => ({
  fireImpact: jest.fn(),
  ImpactMoment: {
    SecondaryCTA: 'secondaryCta',
  },
}));

const mockGoBack = jest.fn();
const mockNavigation = { goBack: mockGoBack };

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

jest.mock('./hooks/useVbaOnboardingRouting', () => ({
  openCompletedVbaAccount: jest.fn(),
}));

const mockOpenCompletedVbaAccount = jest.mocked(openCompletedVbaAccount);

describe('VbaChooseCurrency', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('lists every supported currency, including EUR', () => {
    const { getByTestId } = renderWithProvider(<VbaChooseCurrency />);

    (['BRL', 'USD', 'EUR'] as const).forEach((currency) => {
      expect(
        getByTestId(
          `${VbaChooseCurrencySelectorsIDs.CURRENCY_ROW}-${currency}`,
        ),
      ).toBeOnTheScreen();
    });
  });

  it('opens account details when a currency is pressed', () => {
    const { getByTestId } = renderWithProvider(<VbaChooseCurrency />);

    fireEvent.press(
      getByTestId(`${VbaChooseCurrencySelectorsIDs.CURRENCY_ROW}-EUR`),
    );

    expect(mockOpenCompletedVbaAccount).toHaveBeenCalledWith(mockNavigation);
    expect(fireImpact).toHaveBeenCalledWith(ImpactMoment.SecondaryCTA);
  });

  it('goes back from the header', () => {
    const { getByTestId } = renderWithProvider(<VbaChooseCurrency />);

    fireEvent.press(getByTestId(VbaChooseCurrencySelectorsIDs.BACK_BUTTON));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(fireImpact).not.toHaveBeenCalled();
  });

  it('configures native android_ripple press feedback on Android', () => {
    const originalPlatformOs = Platform.OS;
    Platform.OS = 'android';
    try {
      const { getByTestId } = renderWithProvider(<VbaChooseCurrency />);
      const row = getByTestId(
        `${VbaChooseCurrencySelectorsIDs.CURRENCY_ROW}-BRL`,
      );

      expect(row.props.nativeBackgroundAndroid).toEqual(
        expect.objectContaining({
          type: 'RippleAndroid',
          borderless: false,
        }),
      );
    } finally {
      Platform.OS = originalPlatformOs;
    }
  });
});
