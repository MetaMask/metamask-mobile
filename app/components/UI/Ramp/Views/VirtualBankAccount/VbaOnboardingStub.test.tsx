import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { expectButtonContentWrapperNotCollapsable } from '../../../../../util/test/expectButtonContentWrapperNotCollapsable';
import VbaOnboardingStub, {
  type VbaOnboardingStubVariant,
  VbaOnboardingStubSelectorsIDs,
} from './VbaOnboardingStub';
import { KycOnboardingErrorSelectorsIDs } from '../../../KYC/components/OnboardingError';
import { strings } from '../../../../../../locales/i18n';
import { trackVbaEvent } from './vbaAnalytics';

jest.mock('./vbaAnalytics', () => ({
  ...jest.requireActual('./vbaAnalytics'),
  trackVbaEvent: jest.fn(),
}));

const mockGoBack = jest.fn();
const mockOnContinue = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
  }),
}));

describe('VbaOnboardingStub', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOnContinue.mockResolvedValue(undefined);
  });

  it.each([
    [
      'account_provisioning_error',
      'vba-onboarding-stub-container-account_provisioning_error',
    ],
    ['error', 'vba-onboarding-stub-container-error'],
  ] as const)('renders the %s stub', (variant, testId) => {
    const { getByTestId } = renderWithProvider(
      <VbaOnboardingStub
        variant={variant as VbaOnboardingStubVariant}
        onContinue={mockOnContinue}
      />,
    );

    expect(getByTestId(testId)).toBeOnTheScreen();
  });

  it('renders the account details failure without checklist rows', () => {
    const { getByText, queryByTestId } = renderWithProvider(
      <VbaOnboardingStub variant="error" onContinue={mockOnContinue} />,
    );

    expect(queryByTestId(KycOnboardingErrorSelectorsIDs.LIST)).toBeNull();
    expect(
      getByText(strings('virtual_bank_account.error.title')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('virtual_bank_account.error.description')),
    ).toBeOnTheScreen();
  });

  it('reports continue to its adapter', async () => {
    const { getByTestId } = renderWithProvider(
      <VbaOnboardingStub
        variant="account_provisioning_error"
        onContinue={mockOnContinue}
      />,
    );

    fireEvent.press(getByTestId(VbaOnboardingStubSelectorsIDs.CONTINUE_BUTTON));

    await waitFor(() => {
      expect(mockOnContinue).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps the continue button content wrapper non-collapsable', () => {
    const { getByTestId } = renderWithProvider(
      <VbaOnboardingStub
        variant="account_provisioning_error"
        onContinue={mockOnContinue}
      />,
    );

    expectButtonContentWrapperNotCollapsable(
      getByTestId(VbaOnboardingStubSelectorsIDs.CONTINUE_BUTTON),
      strings('virtual_bank_account.account_provisioning_error.button'),
    );
  });

  it('navigates back from the header', () => {
    const { getByTestId } = renderWithProvider(
      <VbaOnboardingStub variant="error" onContinue={mockOnContinue} />,
    );

    fireEvent.press(getByTestId(VbaOnboardingStubSelectorsIDs.BACK_BUTTON));

    expect(mockGoBack).toHaveBeenCalled();
  });

  it.each([
    ['error', 'vba_error'],
    ['account_provisioning_error', 'vba_account_provisioning_error'],
  ] as const)(
    'tracks Money VBA Error Viewed once for the %s stub',
    (variant, screenName) => {
      const { rerender } = renderWithProvider(
        <VbaOnboardingStub variant={variant} onContinue={mockOnContinue} />,
      );
      rerender(
        <VbaOnboardingStub variant={variant} onContinue={mockOnContinue} />,
      );

      expect(trackVbaEvent).toHaveBeenCalledTimes(1);
      const [event, buildProperties] = jest.mocked(trackVbaEvent).mock.calls[0];
      expect(event).toMatchObject({ category: 'Money VBA Error Viewed' });
      expect(buildProperties()).toMatchObject({ screen_name: screenName });
    },
  );
});
