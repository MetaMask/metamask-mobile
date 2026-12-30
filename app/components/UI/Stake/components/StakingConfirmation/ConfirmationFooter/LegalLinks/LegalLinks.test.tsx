import { expectedWebviewNavigation } from '../../../../../../../util/test/expectedWebviewNavigation';
import React from 'react';
import renderWithProvider from '../../../../../../../util/test/renderWithProvider';
import FooterLegalLinks from './LegalLinks';
import { strings } from '../../../../../../../../locales/i18n';
import { fireEvent } from '@testing-library/react-native';
import AppConstants from '../../../../../../../core/AppConstants';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
  };
});

describe('FooterLegalLinks', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('renders terms of service and risk disclosure links', () => {
    const { getByText } = renderWithProvider(<FooterLegalLinks />);

    expect(getByText(strings('stake.terms_of_service'))).toBeOnTheScreen();
    expect(getByText(strings('stake.risk_disclosure'))).toBeOnTheScreen();
  });

  it('navigates to terms of use web page', () => {
    const { getByText } = renderWithProvider(<FooterLegalLinks />);

    fireEvent.press(getByText(strings('stake.terms_of_service')));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(
      ...expectedWebviewNavigation({
        url: AppConstants.URLS.TERMS_AND_CONDITIONS,
      }),
    );
  });

  it('navigates to risk disclosure web page', () => {
    const { getByText } = renderWithProvider(<FooterLegalLinks />);

    fireEvent.press(getByText(strings('stake.risk_disclosure')));

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(
      ...expectedWebviewNavigation({
        url: AppConstants.URLS.STAKING_RISK_DISCLOSURE,
      }),
    );
  });
});
