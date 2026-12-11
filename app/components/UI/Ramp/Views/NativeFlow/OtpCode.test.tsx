import React from 'react';
import { render, fireEvent, act, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import Logger from '../../../../../util/Logger';
import V2OtpCode, { type V2OtpCodeParams } from './OtpCode';
import { ThemeContext, mockTheme } from '../../../../../util/theme';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    isFocused: () => true,
    addListener: () => jest.fn(),
  }),
}));

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string, params?: Record<string, unknown>) => {
    if (params) return `${key}`;
    return key;
  },
  I18nEvents: { addListener: jest.fn() },
}));

const mockVerifyUserOtp = jest.fn();
const mockSetAuthToken = jest.fn();
const mockSendUserOtp = jest.fn();
const mockGetBuyQuote = jest.fn();
const mockGetSession = jest.fn();

jest.mock('../../headless', () => ({
  getChainIdFromAssetId: () => 'eip155:143',
  getSession: (...args: unknown[]) => mockGetSession(...args),
}));

jest.mock('../../hooks/useTransakController', () => ({
  useTransakController: () => ({
    setAuthToken: mockSetAuthToken,
    verifyUserOtp: mockVerifyUserOtp,
    sendUserOtp: mockSendUserOtp,
    isAuthenticated: false,
    getBuyQuote: mockGetBuyQuote,
  }),
}));

const mockRouteAfterAuthentication = jest.fn();

jest.mock('../../hooks/useTransakRouting', () => ({
  useTransakRouting: () => ({
    routeAfterAuthentication: mockRouteAfterAuthentication,
  }),
}));

jest.mock('../../hooks/useRampsController', () => ({
  useRampsController: () => ({
    selectedToken: { chainId: 'eip155:1' },
    userRegion: { regionCode: 'us-ca', country: { currency: 'USD' } },
    selectedPaymentMethod: { id: 'pm-1' },
  }),
}));

const mockUseParams = jest.fn(
  (): V2OtpCodeParams => ({
    email: 'test@example.com',
    stateToken: 'test-state-token',
    amount: '100',
    currency: 'USD',
    assetId: 'eip155:1/erc20:0x123',
  }),
);

jest.mock('../../../../../util/navigation/navUtils', () => ({
  createNavigationDetails:
    (..._args: unknown[]) =>
    (params: unknown) => ['MockRoute', params],
  useParams: () => mockUseParams(),
}));

jest.mock('../../../../../util/Logger', () => ({
  error: jest.fn(),
}));

jest.mock('../../../../../util/trace', () => ({
  trace: jest.fn(),
  TraceName: { DepositInputOtp: 'DepositInputOtp' },
}));

const mockTrackEvent = jest.fn();
jest.mock('../../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: mockTrackEvent,
    createEventBuilder: () => ({
      addProperties: (props: object) => ({ build: () => ({ ...props }) }),
    }),
  }),
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  getString: jest.fn().mockResolvedValue(''),
}));

jest.mock('react-native-confirmation-code-field', () => ({
  CodeField: ({
    onChangeText,
    value,
    renderCell,
    cellCount,
    editable,
    ...rest
  }: {
    onChangeText: (text: string) => void;
    value: string;
    cellCount: number;
    editable?: boolean;
    renderCell: (info: {
      index: number;
      symbol: string;
      isFocused: boolean;
    }) => React.ReactNode;
    testID?: string;
  }) => {
    const { createElement } = jest.requireActual('react');
    const { TextInput, View } = jest.requireActual('react-native');
    return createElement(
      View,
      null,
      createElement(TextInput, {
        testID: rest.testID || 'otp-code-input',
        onChangeText,
        value,
        editable,
      }),
      Array.from({ length: cellCount }, (_, i) =>
        renderCell({ index: i, symbol: value[i] || '', isFocused: false }),
      ),
    );
  },
  Cursor: () => null,
  useBlurOnFulfill: () => ({ current: { focus: jest.fn() } }),
  useClearByFocusCell: () => [{}, jest.fn()],
}));

jest.mock('../../constants', () => ({
  TRANSAK_SUPPORT_URL: 'https://support.transak.com',
}));

const renderWithTheme = (component: React.ReactElement) =>
  render(
    <ThemeContext.Provider value={mockTheme}>
      {component}
    </ThemeContext.Provider>,
  );

const waitForCooldownAndResend = async (
  getByText: ReturnType<typeof renderWithTheme>['getByText'],
) => {
  for (let i = 0; i < 60; i++) {
    act(() => {
      jest.advanceTimersByTime(1000);
    });
  }
  await act(async () => {
    fireEvent.press(getByText('deposit.otp_code.resend_code_button'));
  });
};

describe('V2OtpCode', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockGetSession.mockReturnValue(undefined);
    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders the OTP input and submit button', () => {
    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    expect(getByTestId('otp-code-input')).toBeOnTheScreen();
    expect(getByTestId('otp-code-submit-button')).toBeOnTheScreen();
  });

  it('calls navigation.goBack when header back is pressed', () => {
    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    fireEvent.press(getByTestId('deposit-back-navbar-button'));

    expect(mockGoBack).toHaveBeenCalled();
    expect(mockTrackEvent).toHaveBeenCalled();
  });

  it('renders the submit button', () => {
    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    expect(getByTestId('otp-code-submit-button')).toBeOnTheScreen();
  });

  it('verifies OTP and navigates on successful submission', async () => {
    jest.useRealTimers();

    const mockToken = { accessToken: 'otp-token', ttl: 3600 };
    mockVerifyUserOtp.mockResolvedValue(mockToken);
    mockSetAuthToken.mockResolvedValue(true);

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    const otpInput = getByTestId('otp-code-input');

    await act(async () => {
      fireEvent.changeText(otpInput, '123456');
    });

    await waitFor(() => {
      expect(mockVerifyUserOtp).toHaveBeenCalledWith(
        'test@example.com',
        '123456',
        'test-state-token',
      );
    });
  });

  it('shows error when OTP verification fails', async () => {
    jest.useRealTimers();

    mockVerifyUserOtp.mockRejectedValue(new Error('Invalid OTP'));

    const { getByTestId, getByText } = renderWithTheme(<V2OtpCode />);

    const otpInput = getByTestId('otp-code-input');

    await act(async () => {
      fireEvent.changeText(otpInput, '123456');
    });

    await waitFor(() => {
      expect(getByText('Invalid OTP')).toBeOnTheScreen();
    });
  });

  it('renders the paste button', () => {
    const { getByTestId } = renderWithTheme(<V2OtpCode />);
    expect(getByTestId('otp-code-paste-button')).toBeOnTheScreen();
  });

  it('fetches buy quote and routes after successful OTP verification', async () => {
    jest.useRealTimers();

    const mockToken = { accessToken: 'otp-token', ttl: 3600 };
    const mockQuote = { quoteId: 'q1', fiatAmount: 100 };
    mockVerifyUserOtp.mockResolvedValue(mockToken);
    mockSetAuthToken.mockResolvedValue(true);
    mockGetBuyQuote.mockResolvedValue(mockQuote);
    mockRouteAfterAuthentication.mockResolvedValue(undefined);

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockGetBuyQuote).toHaveBeenCalledWith(
        'USD',
        'eip155:1/erc20:0x123',
        'eip155:1',
        'pm-1',
        '100',
      );
      expect(mockRouteAfterAuthentication).toHaveBeenCalledWith(mockQuote);
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('requests a $15 quote after headless OTP verification', async () => {
    jest.useRealTimers();
    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '15',
      currency: 'USD',
      assetId: 'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
      headlessSessionId: 'headless-buy-abc',
    });
    mockGetSession.mockReturnValue({
      params: {
        paymentMethodId: '/payments/apple-pay',
        quote: {
          outputCurrency: {
            assetId:
              'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
          },
          quote: {
            amountIn: 15,
            amountOut: 14.3,
            paymentMethod: '/payments/apple-pay',
            providerFee: 0.5,
            networkFee: 0.2,
          },
        },
      },
    });
    mockVerifyUserOtp.mockResolvedValue({
      accessToken: 'otp-token',
      ttl: 3600,
    });
    mockSetAuthToken.mockResolvedValue(true);
    mockGetBuyQuote.mockResolvedValue({
      quoteId: 'q1',
      fiatAmount: 15,
      cryptoAmount: 14.3,
      cryptoCurrency: 'MUSD',
      network: 'monad',
      paymentMethod: 'apple_pay',
      totalFee: 0.7,
      feeBreakdown: [
        { id: 'transak_fee', name: 'Transak fee', value: 0.5 },
        { id: 'network_fee', name: 'Network/Exchange fee', value: 0.2 },
      ],
      requestedAssetId:
        'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
      requestedChainId: 'eip155:143',
    });

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockGetBuyQuote).toHaveBeenCalledWith(
        'USD',
        'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
        'eip155:143',
        '/payments/apple-pay',
        '15',
      );
      expect(mockRouteAfterAuthentication).toHaveBeenCalled();
    });
  });

  it('continues routing when post-OTP fees change', async () => {
    jest.useRealTimers();
    const assetId =
      'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da';
    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '15',
      currency: 'USD',
      assetId,
      headlessSessionId: 'headless-buy-abc',
    });
    mockGetSession.mockReturnValue({
      params: {
        paymentMethodId: '/payments/debit-credit-card',
        quote: {
          outputCurrency: { assetId },
          quote: {
            amountIn: 15,
            amountOut: 14.3,
            paymentMethod: '/payments/debit-credit-card',
            providerFee: 0.5,
            networkFee: 0.2,
          },
        },
      },
    });
    mockVerifyUserOtp.mockResolvedValue({
      accessToken: 'otp-token',
      ttl: 3600,
    });
    mockSetAuthToken.mockResolvedValue(true);
    mockGetBuyQuote.mockResolvedValue({
      quoteId: 'q1',
      fiatAmount: 15,
      cryptoAmount: 14.3,
      cryptoCurrency: 'MUSD',
      network: 'monad',
      paymentMethod: 'credit_debit_card',
      totalFee: 0.8,
      feeBreakdown: [
        { id: 'transak_fee', name: 'Transak fee', value: 0.6 },
        { id: 'network_fee', name: 'Network/Exchange fee', value: 0.2 },
      ],
      requestedAssetId: assetId,
      requestedChainId: 'eip155:143',
    });

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockRouteAfterAuthentication).toHaveBeenCalled();
    });
  });

  it('navigates back to BuildQuote with error when post-auth routing fails', async () => {
    jest.useRealTimers();

    const mockToken = { accessToken: 'otp-token', ttl: 3600 };
    mockVerifyUserOtp.mockResolvedValue(mockToken);
    mockSetAuthToken.mockResolvedValue(true);
    mockGetBuyQuote.mockRejectedValue(new Error('Limit exceeded'));

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('RampAmountInput', {
        nativeFlowError: 'Limit exceeded',
      });
    });
  });

  it('navigates to AMOUNT_INPUT when no amount/currency/assetId params', async () => {
    jest.useRealTimers();

    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: undefined,
      currency: undefined,
      assetId: undefined,
    });

    const mockToken = { accessToken: 'otp-token', ttl: 3600 };
    mockVerifyUserOtp.mockResolvedValue(mockToken);
    mockSetAuthToken.mockResolvedValue(true);

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('RampAmountInput');
    });

    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
    });
  });

  it('recovers missing amount/currency/assetId params from the headless session and userRegion before routing', async () => {
    jest.useRealTimers();

    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: undefined,
      currency: undefined,
      assetId: undefined,
      headlessSessionId: 'headless-buy-abc',
    });
    mockGetSession.mockReturnValue({
      params: {
        amount: 25,
        assetId: 'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
        paymentMethodId: '/payments/debit-credit-card',
        quote: {
          quote: {
            paymentMethod: '/payments/debit-credit-card',
          },
        },
      },
    });

    const mockToken = { accessToken: 'otp-token', ttl: 3600 };
    mockVerifyUserOtp.mockResolvedValue(mockToken);
    mockSetAuthToken.mockResolvedValue(true);
    mockGetBuyQuote.mockResolvedValue({ quoteId: 'q-recovered' });

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockGetBuyQuote).toHaveBeenCalledWith(
        'USD',
        'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
        'eip155:143',
        '/payments/debit-credit-card',
        '25',
      );
      expect(mockRouteAfterAuthentication).toHaveBeenCalledWith({
        quoteId: 'q-recovered',
      });
    });

    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
    });
  });

  it('navigates to HEADLESS_HOST with unexpectedError nativeFlowError when headless and quote params remain missing', async () => {
    jest.useRealTimers();

    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: undefined,
      currency: undefined,
      assetId: undefined,
      headlessSessionId: 'headless-buy-abc',
    });
    mockGetSession.mockReturnValue(undefined);

    const mockToken = { accessToken: 'otp-token', ttl: 3600 };
    mockVerifyUserOtp.mockResolvedValue(mockToken);
    mockSetAuthToken.mockResolvedValue(true);

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    // Missing quote params cannot continue on an already-`continued` Host, so
    // OtpCode surfaces unexpectedError (OTP itself already succeeded) so
    // HeadlessHost fails and dismisses.
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('RampHeadlessHost', {
        headlessSessionId: 'headless-buy-abc',
        nativeFlowError: 'deposit.buildQuote.unexpectedError',
        nativeFlowErrorCode: 'UNKNOWN',
      });
    });

    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
    });
  });

  it('builds the quote entirely from the headless session when route params are only partly present', async () => {
    jest.useRealTimers();
    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '100',
      currency: 'USD',
      assetId: undefined,
      headlessSessionId: 'headless-buy-abc',
    });
    mockGetSession.mockReturnValue({
      status: 'continued',
      params: {
        amount: 25,
        currency: 'EUR',
        assetId: 'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
        paymentMethodId: '/payments/debit-credit-card',
        quote: { quote: { paymentMethod: '/payments/debit-credit-card' } },
      },
    });
    mockVerifyUserOtp.mockResolvedValue({
      accessToken: 'otp-token',
      ttl: 3600,
    });
    mockSetAuthToken.mockResolvedValue(true);
    mockGetBuyQuote.mockResolvedValue({ quoteId: 'q-session' });

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockGetBuyQuote).toHaveBeenCalledWith(
        'EUR',
        'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
        'eip155:143',
        '/payments/debit-credit-card',
        '25',
      );
    });
  });

  it('surfaces unexpectedError instead of quoting when the headless session already ended', async () => {
    jest.useRealTimers();
    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: undefined,
      currency: undefined,
      assetId: undefined,
      headlessSessionId: 'headless-buy-abc',
    });
    mockGetSession.mockReturnValue({
      status: 'cancelled',
      params: {
        amount: 25,
        assetId: 'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
        quote: { quote: { paymentMethod: '/payments/debit-credit-card' } },
      },
    });
    mockVerifyUserOtp.mockResolvedValue({
      accessToken: 'otp-token',
      ttl: 3600,
    });
    mockSetAuthToken.mockResolvedValue(true);

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('RampHeadlessHost', {
        headlessSessionId: 'headless-buy-abc',
        nativeFlowError: 'deposit.buildQuote.unexpectedError',
        nativeFlowErrorCode: 'UNKNOWN',
      });
    });
    expect(mockGetBuyQuote).not.toHaveBeenCalled();
  });

  it('does not use the region currency or controller payment method for a headless session without a payment method', async () => {
    jest.useRealTimers();
    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: undefined,
      currency: undefined,
      assetId: undefined,
      headlessSessionId: 'headless-buy-abc',
    });
    mockGetSession.mockReturnValue({
      status: 'continued',
      params: {
        amount: 25,
        currency: 'EUR',
        assetId: 'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
        quote: { quote: {} },
      },
    });
    mockVerifyUserOtp.mockResolvedValue({
      accessToken: 'otp-token',
      ttl: 3600,
    });
    mockSetAuthToken.mockResolvedValue(true);

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('RampHeadlessHost', {
        headlessSessionId: 'headless-buy-abc',
        nativeFlowError: 'deposit.buildQuote.unexpectedError',
        nativeFlowErrorCode: 'UNKNOWN',
      });
    });
    expect(mockGetBuyQuote).not.toHaveBeenCalled();
  });

  it('surfaces unexpectedError instead of quoting when a headless flow has complete route params but no session', async () => {
    jest.useRealTimers();
    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
      headlessSessionId: 'headless-buy-abc',
    });
    mockGetSession.mockReturnValue(undefined);
    mockVerifyUserOtp.mockResolvedValue({
      accessToken: 'otp-token',
      ttl: 3600,
    });
    mockSetAuthToken.mockResolvedValue(true);

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('RampHeadlessHost', {
        headlessSessionId: 'headless-buy-abc',
        nativeFlowError: 'deposit.buildQuote.unexpectedError',
        nativeFlowErrorCode: 'UNKNOWN',
      });
    });
    expect(mockGetBuyQuote).not.toHaveBeenCalled();
  });

  it('surfaces unexpectedError without throwing when a live headless session has no payment method id and no quote', async () => {
    jest.useRealTimers();
    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: undefined,
      currency: undefined,
      assetId: undefined,
      headlessSessionId: 'headless-buy-abc',
    });
    mockGetSession.mockReturnValue({
      status: 'continued',
      params: {
        amount: 25,
        currency: 'EUR',
        assetId: 'eip155:143/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
      },
    });
    mockVerifyUserOtp.mockResolvedValue({
      accessToken: 'otp-token',
      ttl: 3600,
    });
    mockSetAuthToken.mockResolvedValue(true);

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('RampHeadlessHost', {
        headlessSessionId: 'headless-buy-abc',
        nativeFlowError: 'deposit.buildQuote.unexpectedError',
        nativeFlowErrorCode: 'UNKNOWN',
      });
    });
    expect(mockGetBuyQuote).not.toHaveBeenCalled();
  });

  it('does not fill a missing currency from the region outside a headless flow', async () => {
    jest.useRealTimers();
    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '100',
      currency: undefined,
      assetId: 'eip155:1/erc20:0x123',
    });
    mockVerifyUserOtp.mockResolvedValue({
      accessToken: 'otp-token',
      ttl: 3600,
    });
    mockSetAuthToken.mockResolvedValue(true);

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('RampAmountInput');
    });
    expect(mockGetBuyQuote).not.toHaveBeenCalled();
  });

  it('navigates back to HEADLESS_HOST with nativeFlowError when headless post-auth routing fails', async () => {
    jest.useRealTimers();

    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
      headlessSessionId: 'headless-buy-abc',
    });
    mockGetSession.mockReturnValue({
      status: 'continued',
      params: {
        paymentMethodId: '/payments/debit-credit-card',
        quote: { quote: { paymentMethod: '/payments/debit-credit-card' } },
      },
    });

    const mockToken = { accessToken: 'otp-token', ttl: 3600 };
    mockVerifyUserOtp.mockResolvedValue(mockToken);
    mockSetAuthToken.mockResolvedValue(true);
    mockGetBuyQuote.mockRejectedValue(new Error('Provider unavailable'));

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('RampHeadlessHost', {
        headlessSessionId: 'headless-buy-abc',
        nativeFlowError: 'Provider unavailable',
        nativeFlowErrorCode: 'UNKNOWN',
      });
    });

    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
    });
  });

  it('preserves LIMIT_EXCEEDED code and details when headless post-auth routing fails with LimitExceededError', async () => {
    jest.useRealTimers();

    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
      headlessSessionId: 'headless-buy-abc',
    });
    mockGetSession.mockReturnValue({
      status: 'continued',
      params: {
        paymentMethodId: '/payments/debit-credit-card',
        quote: { quote: { paymentMethod: '/payments/debit-credit-card' } },
      },
    });

    const mockToken = { accessToken: 'otp-token', ttl: 3600 };
    mockVerifyUserOtp.mockResolvedValue(mockToken);
    mockSetAuthToken.mockResolvedValue(true);
    mockGetBuyQuote.mockResolvedValue({ quoteId: 'q-limit' });
    const limitError = new Error('Daily limit exceeded') as Error & {
      headlessBuyErrorCode: string;
      details: Record<string, unknown>;
    };
    limitError.name = 'LimitExceededError';
    limitError.headlessBuyErrorCode = 'LIMIT_EXCEEDED';
    limitError.details = {
      period: 'daily',
      remaining: 50,
      currency: 'USD',
    };
    mockRouteAfterAuthentication.mockRejectedValueOnce(limitError);

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('RampHeadlessHost', {
        headlessSessionId: 'headless-buy-abc',
        nativeFlowError: 'Daily limit exceeded',
        nativeFlowErrorCode: 'LIMIT_EXCEEDED',
        nativeFlowErrorDetails: {
          period: 'daily',
          remaining: 50,
          currency: 'USD',
        },
      });
    });

    mockUseParams.mockReturnValue({
      email: 'test@example.com',
      stateToken: 'test-state-token',
      amount: '100',
      currency: 'USD',
      assetId: 'eip155:1/erc20:0x123',
    });
  });

  it('handles resend OTP', async () => {
    mockSendUserOtp.mockResolvedValue({ stateToken: 'new-state-token' });

    const { getByText } = renderWithTheme(<V2OtpCode />);

    await waitForCooldownAndResend(getByText);

    await waitFor(() => {
      expect(mockSendUserOtp).toHaveBeenCalledWith('test@example.com');
    });
  });

  it('shows cooldown state after resend', async () => {
    mockSendUserOtp.mockResolvedValue({ stateToken: 'new-state-token' });

    const { getByText } = renderWithTheme(<V2OtpCode />);

    await waitForCooldownAndResend(getByText);

    await waitFor(() => {
      expect(getByText('deposit.otp_code.resend_cooldown')).toBeOnTheScreen();
    });
  });

  it('shows error when verifyUserOtp returns null', async () => {
    jest.useRealTimers();

    mockVerifyUserOtp.mockResolvedValue(null);

    const { getByTestId, getByText } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123456');
    });

    await waitFor(() => {
      expect(getByText('No response from verifyUserOtp')).toBeOnTheScreen();
    });
  });

  it('does not submit when code length is less than 6', async () => {
    jest.useRealTimers();

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.changeText(getByTestId('otp-code-input'), '123');
    });

    expect(mockVerifyUserOtp).not.toHaveBeenCalled();
  });

  it('handles paste from clipboard', async () => {
    jest.useRealTimers();

    const Clipboard = jest.requireMock('@react-native-clipboard/clipboard') as {
      getString: jest.Mock;
    };
    Clipboard.getString.mockResolvedValue('654321');

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    await act(async () => {
      fireEvent.press(getByTestId('otp-code-paste-button'));
    });

    await waitFor(() => {
      expect(Clipboard.getString).toHaveBeenCalled();
    });
  });

  it('shows error when sendUserOtp API fails', async () => {
    mockSendUserOtp.mockRejectedValue(new Error('Network error'));

    const { getByText } = renderWithTheme(<V2OtpCode />);

    await waitForCooldownAndResend(getByText);

    await waitFor(() => {
      expect(getByText('Network error')).toBeOnTheScreen();
    });
  });

  it('ignores OTP input changes while verification request is in-flight', async () => {
    jest.useRealTimers();

    let resolveAttempt: (value: unknown) => void = () => undefined;
    const attemptPromise = new Promise((resolve) => {
      resolveAttempt = resolve;
    });

    mockVerifyUserOtp.mockImplementationOnce(() => attemptPromise);

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    const otpInput = getByTestId('otp-code-input');

    await act(async () => {
      fireEvent.changeText(otpInput, '123456');
    });

    await waitFor(() => {
      expect(mockVerifyUserOtp).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      fireEvent.changeText(otpInput, '654321');
    });

    expect(otpInput.props.value).toBe('123456');

    await act(async () => {
      resolveAttempt(null);
    });
  });

  it('sets input to non-editable while verification request is in-flight', async () => {
    jest.useRealTimers();

    let resolveAttempt: (value: unknown) => void = () => undefined;
    const attemptPromise = new Promise((resolve) => {
      resolveAttempt = resolve;
    });

    mockVerifyUserOtp.mockImplementationOnce(() => attemptPromise);

    const { getByTestId } = renderWithTheme(<V2OtpCode />);

    const otpInput = getByTestId('otp-code-input');

    expect(otpInput.props.editable).not.toBe(false);

    await act(async () => {
      fireEvent.changeText(otpInput, '123456');
    });

    await waitFor(() => {
      expect(mockVerifyUserOtp).toHaveBeenCalledTimes(1);
    });

    expect(otpInput.props.editable).toBe(false);

    await act(async () => {
      resolveAttempt(null);
    });
  });

  it('shows fallback error when sendUserOtp fails without message', async () => {
    mockSendUserOtp.mockRejectedValue(new Error());

    const { getByText } = renderWithTheme(<V2OtpCode />);

    await waitForCooldownAndResend(getByText);

    await waitFor(() => {
      expect(getByText('deposit.otp_code.resend_code_error')).toBeOnTheScreen();
    });
  });
  describe('contact support', () => {
    const exhaustResendAttempts = async (
      getByText: ReturnType<typeof renderWithTheme>['getByText'],
    ) => {
      for (let attempt = 0; attempt < 5; attempt++) {
        await waitForCooldownAndResend(getByText);
      }
    };

    let openURL: jest.SpyInstance;

    beforeEach(() => {
      mockSendUserOtp.mockResolvedValue({ stateToken: 'new-state-token' });
      openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    });

    afterEach(() => {
      openURL.mockRestore();
    });

    it('opens Transak support once resend attempts are exhausted', async () => {
      const { getByText } = renderWithTheme(<V2OtpCode />);

      await exhaustResendAttempts(getByText);
      fireEvent.press(getByText('deposit.otp_code.contact_support'));

      expect(openURL).toHaveBeenCalledWith('https://support.transak.com');
    });

    it('logs when the support URL cannot be opened', async () => {
      const openError = new Error('cannot open');
      openURL.mockRejectedValue(openError);
      const { getByText } = renderWithTheme(<V2OtpCode />);

      await exhaustResendAttempts(getByText);
      await act(async () => {
        fireEvent.press(getByText('deposit.otp_code.contact_support'));
      });

      expect(Logger.error).toHaveBeenCalledWith(
        openError,
        'Failed to open Transak support URL',
      );
    });
  });
});
