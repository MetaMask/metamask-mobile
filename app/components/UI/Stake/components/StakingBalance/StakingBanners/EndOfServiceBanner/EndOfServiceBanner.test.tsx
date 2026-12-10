import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { strings } from '../../../../../../../../locales/i18n';
import renderWithProvider from '../../../../../../../util/test/renderWithProvider';
import EndOfServiceBanner, {
  END_OF_SERVICE_BANNER_TEST_IDS,
} from './EndOfServiceBanner';

describe('EndOfServiceBanner', () => {
  it('renders the end-of-service warning copy and CTA', () => {
    const { getByTestId, getByText } = renderWithProvider(
      <EndOfServiceBanner onActionPress={jest.fn()} />,
    );

    expect(
      getByTestId(END_OF_SERVICE_BANNER_TEST_IDS.BANNER),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('stake.end_of_service_banner.description')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('stake.end_of_service_banner.cta')),
    ).toBeOnTheScreen();
  });

  it('calls onActionPress when the CTA is pressed', () => {
    const onActionPress = jest.fn();
    const { getByTestId } = renderWithProvider(
      <EndOfServiceBanner onActionPress={onActionPress} />,
    );

    fireEvent.press(getByTestId(END_OF_SERVICE_BANNER_TEST_IDS.CTA));

    expect(onActionPress).toHaveBeenCalledTimes(1);
  });
});
