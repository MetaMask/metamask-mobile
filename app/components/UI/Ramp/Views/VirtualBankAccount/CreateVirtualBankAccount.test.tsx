import React from 'react';
import { Linking } from 'react-native';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { expectButtonContentWrapperNotCollapsable } from '../../../../../util/test/expectButtonContentWrapperNotCollapsable';
import { strings } from '../../../../../../locales/i18n';
import Logger from '../../../../../util/Logger';
import CreateVirtualBankAccount from './CreateVirtualBankAccount';
import { CreateVirtualBankAccountSelectorsIDs } from './CreateVirtualBankAccount.testIds';
import { useKycDisclaimers } from './hooks/useKycDisclaimers';
import useMoneyVaultApy from '../../../Money/hooks/useMoneyVaultApy';
import { useVbaArrivalTime } from './hooks/useVbaArrivalTime';
import { trackVbaEvent } from './vbaAnalytics';
import { useScreenPerformance } from '../../../../../hooks/useScreenPerformance';
import {
  VBA_SCREEN_CONTENT_STATE,
  VBA_SCREEN_ID,
  VBA_SCREEN_PERFORMANCE_CONFIG,
} from './vbaScreenPerformance';

const mockOnSuccess = jest.fn();
const mockGoBack = jest.fn();
const mockFetchIdosEnclaveJwks = jest.fn();
const mockFetchIdosRelayJwks = jest.fn();
const mockEnsureLocalUserSecret = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
  }),
}));

jest.mock('../../../../../core/Engine', () => ({
  context: {
    KycService: {
      fetchIdosEnclaveJwks: (...args: unknown[]) =>
        mockFetchIdosEnclaveJwks(...args),
      fetchIdosRelayJwks: (...args: unknown[]) =>
        mockFetchIdosRelayJwks(...args),
    },
    KycController: {
      ensureLocalUserSecret: (...args: unknown[]) =>
        mockEnsureLocalUserSecret(...args),
    },
  },
}));

jest.mock('../../../../../util/Logger', () => ({
  error: jest.fn(),
}));

jest.mock('./vbaAnalytics', () => ({
  ...jest.requireActual('./vbaAnalytics'),
  trackVbaEvent: jest.fn(),
}));

jest.mock('./hooks/useKycDisclaimers');
const mockUseKycDisclaimers = jest.mocked(useKycDisclaimers);
const mockRetry = jest.fn();
const mockAcceptDisclaimers = jest.fn();

jest.mock('../../../Money/hooks/useMoneyVaultApy', () => ({
  __esModule: true,
  default: jest.fn(),
}));
const mockUseMoneyVaultApy = jest.mocked(useMoneyVaultApy);

jest.mock('./hooks/useVbaArrivalTime');
const mockUseVbaArrivalTime = jest.mocked(useVbaArrivalTime);

jest.mock('../../../../../hooks/useScreenPerformance');
const mockUseScreenPerformance = jest.mocked(useScreenPerformance);

// Iron sends only the MoonPay Enterprise T&C, and its `display_name` does not
// say "MoonPay" — the screen rewords the label client-side.
const termsDisclaimer = {
  id: 'd-2',
  url: 'https://moonpay.example/terms',
  display_name: 'Terms and Conditions',
};

describe('CreateVirtualBankAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetAllMocks();
    mockUseKycDisclaimers.mockReturnValue({
      disclaimers: [termsDisclaimer],
      isLoading: false,
      isAccepting: false,
      error: null,
      acceptDisclaimers: mockAcceptDisclaimers,
      retry: mockRetry,
    });
    mockAcceptDisclaimers.mockResolvedValue(true);
    mockFetchIdosEnclaveJwks.mockResolvedValue(undefined);
    mockFetchIdosRelayJwks.mockResolvedValue(undefined);
    mockEnsureLocalUserSecret.mockResolvedValue(undefined);
    mockUseMoneyVaultApy.mockReturnValue({
      apyPercent: 4.2,
    } as unknown as ReturnType<typeof useMoneyVaultApy>);
    // Arrival-row behavior is covered by CreateVirtualBankAccount.view.test.tsx
    // (real hooks); the stub keeps KYC/CTA/APY tests off the payment-methods query.
    mockUseVbaArrivalTime.mockReturnValue({
      arrivalTitle: 'Arrives in a few business days',
    });
  });

  it('renders the intro design with feature rows and footer', () => {
    const { getByText, getByTestId } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );

    expect(getByText('Add funds from your bank')).toBeOnTheScreen();
    expect(getByText('No fees from MetaMask')).toBeOnTheScreen();
    expect(getByText('Arrives in a few business days')).toBeOnTheScreen();
    expect(getByText('Set up once, use anytime')).toBeOnTheScreen();
    expect(getByText('Starts earning right away')).toBeOnTheScreen();
    expect(getByText('Powered by')).toBeOnTheScreen();
    expect(
      getByTestId(
        CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
      ),
    ).toBeOnTheScreen();
    expect(getByText('Get account details')).toBeOnTheScreen();
    expect(getByText('Funds earn 4.2% APY as mUSD.')).toBeOnTheScreen();
    expect(mockUseScreenPerformance).toHaveBeenCalledWith({
      config: VBA_SCREEN_PERFORMANCE_CONFIG,
      screenId: VBA_SCREEN_ID.VENDOR_TERMS,
      contentReady: true,
      contentState: VBA_SCREEN_CONTENT_STATE.POPULATED,
    });
  });

  it('shows the earn copy without a number when APY is unavailable', () => {
    mockUseMoneyVaultApy.mockReturnValue({
      apyPercent: undefined,
    } as unknown as ReturnType<typeof useMoneyVaultApy>);

    const { getByText, queryByText } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );

    expect(getByText('Funds earn APY as mUSD.')).toBeOnTheScreen();
    expect(queryByText('Funds earn 4.2% APY as mUSD.')).toBeNull();
  });

  it('navigates back when the header back button is pressed', () => {
    const { getByTestId } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );

    fireEvent.press(
      getByTestId(CreateVirtualBankAccountSelectorsIDs.BACK_BUTTON),
    );

    expect(mockGoBack).toHaveBeenCalled();
  });

  it('stores vendor terms locally before advancing to email', async () => {
    const { getByTestId } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );

    const button = getByTestId(
      CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
    );
    expect(button).toBeEnabled();

    fireEvent.press(button);

    await waitFor(() => {
      expect(mockAcceptDisclaimers).toHaveBeenCalled();
      expect(mockOnSuccess).toHaveBeenCalled();
    });
  });

  it('keeps the CTA disabled while advancing', async () => {
    let resolveSuccess: (() => void) | undefined;
    mockOnSuccess.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSuccess = resolve;
        }),
    );
    const { getByTestId } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );
    const button = getByTestId(
      CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
    );

    fireEvent.press(button);

    await waitFor(() => {
      expect(button).toBeDisabled();
      expect(mockOnSuccess).toHaveBeenCalledTimes(1);
    });

    fireEvent.press(button);
    expect(mockOnSuccess).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSuccess?.();
    });

    // Component-view and integration tests cannot observe Fabric's Android
    // removal transition. Success leaves the CTA busy so a second tap cannot
    // start another advance while this screen is leaving.
    await waitFor(() => {
      expect(button).toBeDisabled();
    });
  });

  it('keeps the button label from being re-parented while the screen is removed', () => {
    const { getByTestId } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );

    // Loading toggles whether Fabric flattens the button content row. Pinning
    // that row stops the label moving during the Android removal transition.
    expectButtonContentWrapperNotCollapsable(
      getByTestId(
        CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
      ),
      strings('virtual_bank_account.create_virtual_bank_account.button'),
    );
  });

  it('reenables the CTA when vendor terms are not accepted', async () => {
    mockAcceptDisclaimers.mockResolvedValue(false);
    const { getByTestId } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );
    const button = getByTestId(
      CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
    );

    fireEvent.press(button);

    await waitFor(() => {
      expect(mockAcceptDisclaimers).toHaveBeenCalledTimes(1);
      expect(button).toBeEnabled();
    });
    expect(mockOnSuccess).not.toHaveBeenCalled();
  });

  it('reenables the CTA when advancing throws', async () => {
    mockOnSuccess.mockRejectedValue(new Error('navigation failed'));
    const { getByTestId } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );
    const button = getByTestId(
      CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
    );

    fireEvent.press(button);

    await waitFor(() => {
      expect(mockOnSuccess).toHaveBeenCalledTimes(1);
      expect(button).toBeEnabled();
    });
  });

  it('shows a skeleton loader instead of any disclaimer links while the fetch is in flight, and disables the CTA', () => {
    mockUseKycDisclaimers.mockReturnValue({
      disclaimers: null,
      isLoading: true,
      isAccepting: false,
      error: null,
      acceptDisclaimers: mockAcceptDisclaimers,
      retry: mockRetry,
    });

    const { getByTestId, queryByText } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );

    expect(
      getByTestId(CreateVirtualBankAccountSelectorsIDs.DISCLAIMERS_LOADING),
    ).toBeOnTheScreen();
    // The hardcoded Privacy Policy waits for the Iron catalog too.
    expect(queryByText("MoonPay's Privacy Policy")).toBeNull();
    expect(
      getByTestId(
        CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
      ),
    ).toBeDisabled();
  });

  it('renders no disclaimer links and disables the CTA when the fetch comes back empty and is not loading', () => {
    mockUseKycDisclaimers.mockReturnValue({
      disclaimers: null,
      isLoading: false,
      isAccepting: false,
      error: null,
      acceptDisclaimers: mockAcceptDisclaimers,
      retry: mockRetry,
    });

    const { queryByTestId, queryByText, getByTestId } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );

    expect(
      queryByTestId(CreateVirtualBankAccountSelectorsIDs.DISCLAIMERS_LOADING),
    ).not.toBeOnTheScreen();
    expect(
      queryByTestId(
        `${CreateVirtualBankAccountSelectorsIDs.DISCLAIMER_LINK}-d-1`,
      ),
    ).not.toBeOnTheScreen();
    expect(queryByText("MoonPay's Privacy Policy")).toBeNull();
    expect(
      getByTestId(
        CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
      ),
    ).toBeDisabled();
    expect(mockUseScreenPerformance).toHaveBeenCalledWith({
      config: VBA_SCREEN_PERFORMANCE_CONFIG,
      screenId: VBA_SCREEN_ID.VENDOR_TERMS,
      contentReady: true,
      contentState: VBA_SCREEN_CONTENT_STATE.EMPTY,
    });
  });

  it('renders the hardcoded MoonPay Privacy Policy link and opens the MoonPay privacy URL when pressed', () => {
    const spy = jest.spyOn(Linking, 'openURL');
    const { getByText, queryByText } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );

    expect(getByText("MoonPay's Privacy Policy")).toBeOnTheScreen();
    // The Iron T&C comes reworded, so the raw vendor name must not leak through.
    expect(queryByText('Terms and Conditions')).toBeNull();

    fireEvent.press(getByText("MoonPay's Privacy Policy"));

    expect(spy).toHaveBeenCalledWith(
      'https://www.moonpay.com/legal/privacy_policy',
    );
  });

  it('renders the Iron T&C link with the MoonPay label and opens the Iron URL when pressed', () => {
    const spy = jest.spyOn(Linking, 'openURL');
    const { getByText } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );

    expect(getByText("MoonPay's Terms and Conditions")).toBeOnTheScreen();

    fireEvent.press(getByText("MoonPay's Terms and Conditions"));

    expect(spy).toHaveBeenCalledWith('https://moonpay.example/terms');
  });

  it('labels multiple Iron links by their vendor display name instead of the single-T&C rewording', () => {
    mockUseKycDisclaimers.mockReturnValue({
      disclaimers: [
        termsDisclaimer,
        {
          id: 'd-3',
          url: 'https://moonpay.example/other',
          display_name: 'Other Document',
        },
      ],
      isLoading: false,
      isAccepting: false,
      error: null,
      acceptDisclaimers: mockAcceptDisclaimers,
      retry: mockRetry,
    });

    const { getByText } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );

    expect(getByText('Terms and Conditions')).toBeOnTheScreen();
    expect(getByText('Other Document')).toBeOnTheScreen();
  });

  it('renders the full agreement sentence with a closing period', () => {
    const { getByText } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );

    expect(
      getByText(
        "By continuing, you are acknowledging that you have read and agreed to MoonPay's Privacy Policy and MoonPay's Terms and Conditions.",
      ),
    ).toBeOnTheScreen();
  });

  it('shows an error with a retry action and keeps the CTA disabled when the fetch fails', () => {
    mockUseKycDisclaimers.mockReturnValue({
      disclaimers: null,
      isLoading: false,
      isAccepting: false,
      error: 'Request timed out',
      acceptDisclaimers: mockAcceptDisclaimers,
      retry: mockRetry,
    });

    const { getByTestId, getByText, queryByText } = renderWithProvider(
      <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
    );

    expect(
      getByTestId(CreateVirtualBankAccountSelectorsIDs.DISCLAIMERS_ERROR),
    ).toBeOnTheScreen();
    expect(queryByText("MoonPay's Privacy Policy")).toBeNull();
    expect(
      getByTestId(
        CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
      ),
    ).toBeDisabled();
    expect(mockUseScreenPerformance).toHaveBeenCalledWith({
      config: VBA_SCREEN_PERFORMANCE_CONFIG,
      screenId: VBA_SCREEN_ID.VENDOR_TERMS,
      contentReady: true,
      contentState: VBA_SCREEN_CONTENT_STATE.ERROR,
    });

    fireEvent.press(getByText('Try again'));
    expect(mockRetry).toHaveBeenCalledTimes(1);
  });

  describe('idOS JWKS prefetch', () => {
    it('fetches both idOS JWKS once the disclaimers request has settled', async () => {
      renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      await waitFor(() => {
        expect(mockFetchIdosEnclaveJwks).toHaveBeenCalledTimes(1);
        expect(mockFetchIdosRelayJwks).toHaveBeenCalledTimes(1);
      });
    });

    it('leaves both JWKS fetches uncalled while the disclaimers request is still loading', () => {
      mockUseKycDisclaimers.mockReturnValue({
        disclaimers: null,
        isLoading: true,
        isAccepting: false,
        error: null,
        acceptDisclaimers: mockAcceptDisclaimers,
        retry: mockRetry,
      });

      renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      expect(mockFetchIdosEnclaveJwks).not.toHaveBeenCalled();
      expect(mockFetchIdosRelayJwks).not.toHaveBeenCalled();
    });

    it('fetches both idOS JWKS when the disclaimers request fails', async () => {
      mockUseKycDisclaimers.mockReturnValue({
        disclaimers: null,
        isLoading: false,
        isAccepting: false,
        error: 'Request timed out',
        acceptDisclaimers: mockAcceptDisclaimers,
        retry: mockRetry,
      });

      renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      await waitFor(() => {
        expect(mockFetchIdosEnclaveJwks).toHaveBeenCalledTimes(1);
        expect(mockFetchIdosRelayJwks).toHaveBeenCalledTimes(1);
      });
    });

    it('logs a rejected JWKS fetch and keeps the continue button enabled', async () => {
      const jwksError = new Error('enclave JWKS unavailable');
      mockFetchIdosEnclaveJwks.mockRejectedValue(jwksError);

      const { getByTestId } = renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      await waitFor(() =>
        expect(Logger.error).toHaveBeenCalledWith(jwksError, {
          tags: { feature: 'vba-onboarding' },
          context: {
            name: 'CreateVirtualBankAccount',
            data: { step: 'fetchIdosEnclaveJwks' },
          },
        }),
      );
      expect(mockFetchIdosRelayJwks).toHaveBeenCalledTimes(1);
      expect(
        getByTestId(
          CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
        ),
      ).toBeEnabled();
    });

    it('fetches each JWKS once when the disclaimers hook re-renders after loading settles', () => {
      const { rerender } = renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      rerender(<CreateVirtualBankAccount onSuccess={mockOnSuccess} />);

      expect(mockFetchIdosEnclaveJwks).toHaveBeenCalledTimes(1);
      expect(mockFetchIdosRelayJwks).toHaveBeenCalledTimes(1);
    });
  });

  describe('ensureLocalUserSecret', () => {
    it('calls KycController.ensureLocalUserSecret once the disclaimers request has settled', async () => {
      renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      await waitFor(() =>
        expect(mockEnsureLocalUserSecret).toHaveBeenCalledTimes(1),
      );
    });

    it('does not call ensureLocalUserSecret while the disclaimers request is still loading', () => {
      mockUseKycDisclaimers.mockReturnValue({
        disclaimers: null,
        isLoading: true,
        isAccepting: false,
        error: null,
        acceptDisclaimers: mockAcceptDisclaimers,
        retry: mockRetry,
      });

      renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      expect(mockEnsureLocalUserSecret).not.toHaveBeenCalled();
    });

    it('still calls ensureLocalUserSecret when the disclaimers request fails', async () => {
      mockUseKycDisclaimers.mockReturnValue({
        disclaimers: null,
        isLoading: false,
        isAccepting: false,
        error: 'Request timed out',
        acceptDisclaimers: mockAcceptDisclaimers,
        retry: mockRetry,
      });

      renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      await waitFor(() =>
        expect(mockEnsureLocalUserSecret).toHaveBeenCalledTimes(1),
      );
    });

    it('logs and swallows a rejection instead of blocking the screen', async () => {
      const secretError = new Error('user storage unavailable');
      mockEnsureLocalUserSecret.mockRejectedValue(secretError);

      const { getByTestId } = renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      await waitFor(() =>
        expect(Logger.error).toHaveBeenCalledWith(secretError, {
          tags: { feature: 'vba-onboarding' },
          context: {
            name: 'CreateVirtualBankAccount',
            data: { step: 'ensureLocalUserSecret' },
          },
        }),
      );

      expect(
        getByTestId(
          CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
        ),
      ).toBeEnabled();
    });

    it('does not call ensureLocalUserSecret more than once when the disclaimers hook re-renders after loading settles', () => {
      const { rerender } = renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      rerender(<CreateVirtualBankAccount onSuccess={mockOnSuccess} />);

      expect(mockEnsureLocalUserSecret).toHaveBeenCalledTimes(1);
    });
  });

  describe('analytics', () => {
    const vendorTermsProperties = () =>
      jest
        .mocked(trackVbaEvent)
        .mock.calls.filter(
          ([event]) => event.category === 'Money VBA Vendor Terms Updated',
        )
        .map(([, buildProperties]) => buildProperties());
    const vendorTermsStatuses = () =>
      vendorTermsProperties().map((properties) => properties.status);

    it('tracks viewed once when the screen opens', () => {
      renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      expect(vendorTermsStatuses()).toStrictEqual(['viewed']);
    });

    it('tracks failed with a failure reason when the terms are unavailable', () => {
      mockUseKycDisclaimers.mockReturnValue({
        disclaimers: null,
        isLoading: false,
        isAccepting: false,
        error: 'No KYC disclaimers returned',
        acceptDisclaimers: mockAcceptDisclaimers,
        retry: mockRetry,
      });

      renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      expect(vendorTermsStatuses()).toStrictEqual(['viewed', 'failed']);
      expect(vendorTermsProperties().at(-1)).toMatchObject({
        failure_reason: 'terms_unavailable',
      });
    });

    it('tracks accepted after the terms are saved and before advancing', async () => {
      const { getByTestId } = renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      await act(async () => {
        fireEvent.press(
          getByTestId(
            CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
          ),
        );
      });

      await waitFor(() =>
        expect(vendorTermsStatuses()).toStrictEqual(['viewed', 'accepted']),
      );
      const acceptedCall = jest
        .mocked(trackVbaEvent)
        .mock.invocationCallOrder.at(-1) as number;
      expect(acceptedCall).toBeLessThan(
        mockOnSuccess.mock.invocationCallOrder[0],
      );
    });

    it('tracks a submission failure when the terms loaded but were not saved', async () => {
      mockAcceptDisclaimers.mockResolvedValue(false);
      const { getByTestId } = renderWithProvider(
        <CreateVirtualBankAccount onSuccess={mockOnSuccess} />,
      );

      await act(async () => {
        fireEvent.press(
          getByTestId(
            CreateVirtualBankAccountSelectorsIDs.AGREE_AND_CONTINUE_BUTTON,
          ),
        );
      });

      expect(vendorTermsStatuses()).toStrictEqual(['viewed', 'failed']);
      expect(vendorTermsProperties().at(-1)).toMatchObject({
        failure_reason: 'terms_submission_failed',
      });
      expect(mockOnSuccess).not.toHaveBeenCalled();
    });
  });
});
