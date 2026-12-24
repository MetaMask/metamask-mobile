import React from 'react';
import { render, act } from '@testing-library/react-native';
import KycWebview from './KycWebview';
import { ThemeContext, mockTheme } from '../../../../../util/theme';

const mockRouteAfterAuthentication = jest.fn().mockResolvedValue(undefined);

jest.mock('../../hooks/useTransakRouting', () => ({
  useTransakRouting: () => ({
    routeAfterAuthentication: mockRouteAfterAuthentication,
  }),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    setOptions: jest.fn(),
  }),
}));

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
  I18nEvents: { addListener: jest.fn() },
}));

jest.mock('../../../../../util/Logger', () => ({
  error: jest.fn(),
}));

const mockQuote = { id: 'quote-123' };

jest.mock('../../../../../util/navigation/navUtils', () => ({
  createNavigationDetails:
    (..._args: unknown[]) =>
    (params: unknown) => ['MockRoute', params],
  useParams: () => ({
    url: 'https://kyc.example.com',
    providerName: 'Transak',
    workFlowRunId: 'wf-test-456',
    quote: mockQuote,
    amount: 100,
  }),
}));

let mockIdProofStatus: 'SUBMITTED' | 'NOT_SUBMITTED' | null = null;
const mockStartPolling = jest.fn();
const mockStopPolling = jest.fn();

jest.mock('../../hooks/useTransakIdProofPolling', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    idProofStatus: mockIdProofStatus,
    loading: false,
    error: null,
    startPolling: mockStartPolling,
    stopPolling: mockStopPolling,
  })),
}));

// Mock Checkout to render a simple placeholder
jest.mock('../Checkout', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
  const { View, Text } = require('react-native');
  return {
    __esModule: true,
    default: () => (
      <View testID="checkout-mock">
        <Text>Checkout Mock</Text>
      </View>
    ),
  };
});

const renderWithTheme = (component: React.ReactElement) =>
  render(
    <ThemeContext.Provider value={mockTheme}>
      {component}
    </ThemeContext.Provider>,
  );

describe('KycWebview', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIdProofStatus = null;
  });

  it('renders Checkout component', () => {
    const { getByTestId } = renderWithTheme(<KycWebview />);
    expect(getByTestId('checkout-mock')).toBeOnTheScreen();
  });

  it('does not route when idProofStatus is initially SUBMITTED (loop guard)', () => {
    mockIdProofStatus = 'SUBMITTED';

    renderWithTheme(<KycWebview />);

    expect(mockRouteAfterAuthentication).not.toHaveBeenCalled();
  });

  it('does not call routeAfterAuthentication when status is not SUBMITTED', () => {
    mockIdProofStatus = 'NOT_SUBMITTED';

    renderWithTheme(<KycWebview />);

    expect(mockRouteAfterAuthentication).not.toHaveBeenCalled();
  });

  it('does not call routeAfterAuthentication when status is null', () => {
    mockIdProofStatus = null;

    renderWithTheme(<KycWebview />);

    expect(mockRouteAfterAuthentication).not.toHaveBeenCalled();
  });

  it('does not call routeAfterAuthentication twice after transition', async () => {
    mockIdProofStatus = 'NOT_SUBMITTED';

    const { rerender } = renderWithTheme(<KycWebview />);

    mockIdProofStatus = 'SUBMITTED';
    rerender(
      <ThemeContext.Provider value={mockTheme}>
        <KycWebview />
      </ThemeContext.Provider>,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockRouteAfterAuthentication).toHaveBeenCalledTimes(1);

    // Re-render again — hasNavigatedRef should prevent second call
    rerender(
      <ThemeContext.Provider value={mockTheme}>
        <KycWebview />
      </ThemeContext.Provider>,
    );

    expect(mockRouteAfterAuthentication).toHaveBeenCalledTimes(1);
  });

  it('logs error when routeAfterAuthentication fails', async () => {
    const Logger: { error: jest.Mock } = jest.requireMock(
      '../../../../../util/Logger',
    );
    mockRouteAfterAuthentication.mockRejectedValueOnce(
      new Error('Route failed'),
    );
    mockIdProofStatus = 'NOT_SUBMITTED';

    const { rerender } = renderWithTheme(<KycWebview />);

    mockIdProofStatus = 'SUBMITTED';
    rerender(
      <ThemeContext.Provider value={mockTheme}>
        <KycWebview />
      </ThemeContext.Provider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(Logger.error).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        message: 'KycWebview::routeAfterAuthentication error',
      }),
    );
  });

  it('retries after routeAfterAuthentication failure when status changes', async () => {
    mockRouteAfterAuthentication
      .mockRejectedValueOnce(new Error('Route failed'))
      .mockResolvedValueOnce(undefined);
    mockIdProofStatus = 'NOT_SUBMITTED';

    const { rerender } = renderWithTheme(<KycWebview />);

    // Transition to SUBMITTED (first call fails, ref resets)
    mockIdProofStatus = 'SUBMITTED';
    rerender(
      <ThemeContext.Provider value={mockTheme}>
        <KycWebview />
      </ThemeContext.Provider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockRouteAfterAuthentication).toHaveBeenCalledTimes(1);

    // Status changes away then back to SUBMITTED (second call succeeds)
    mockIdProofStatus = 'NOT_SUBMITTED';
    rerender(
      <ThemeContext.Provider value={mockTheme}>
        <KycWebview />
      </ThemeContext.Provider>,
    );

    mockIdProofStatus = 'SUBMITTED';
    rerender(
      <ThemeContext.Provider value={mockTheme}>
        <KycWebview />
      </ThemeContext.Provider>,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockRouteAfterAuthentication).toHaveBeenCalledTimes(2);
  });

  it('passes workFlowRunId to useTransakIdProofPolling', () => {
    const mockHook: { default: jest.Mock } = jest.requireMock(
      '../../hooks/useTransakIdProofPolling',
    );

    renderWithTheme(<KycWebview />);

    expect(mockHook.default).toHaveBeenCalledWith('wf-test-456', 2000, true, 0);
  });

  it('does not start polling when workFlowRunId is empty', () => {
    const mockParams = jest.requireMock(
      '../../../../../util/navigation/navUtils',
    );
    const originalUseParams = mockParams.useParams;

    const mockHook: { default: jest.Mock } = jest.requireMock(
      '../../hooks/useTransakIdProofPolling',
    );
    mockHook.default.mockClear();

    mockParams.useParams = jest.fn(() => ({
      url: 'https://kyc.example.com',
      providerName: 'Transak',
      workFlowRunId: '',
      quote: mockQuote,
      amount: 100,
    }));

    renderWithTheme(<KycWebview />);

    const calls = mockHook.default.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall[0]).toBe('');
    expect(lastCall[1]).toBe(2000);
    expect(lastCall[2]).toBe(false);
    expect(lastCall[3]).toBe(0);

    mockParams.useParams = originalUseParams;
  });

  it('does not route when status is SUBMITTED from the start', () => {
    mockIdProofStatus = 'SUBMITTED';

    renderWithTheme(<KycWebview />);

    expect(mockRouteAfterAuthentication).not.toHaveBeenCalled();
  });

  it('routes when status transitions from NOT_SUBMITTED to SUBMITTED', async () => {
    mockIdProofStatus = 'NOT_SUBMITTED';

    const { rerender } = renderWithTheme(<KycWebview />);

    expect(mockRouteAfterAuthentication).not.toHaveBeenCalled();

    mockIdProofStatus = 'SUBMITTED';
    rerender(
      <ThemeContext.Provider value={mockTheme}>
        <KycWebview />
      </ThemeContext.Provider>,
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockRouteAfterAuthentication).toHaveBeenCalledTimes(1);
    expect(mockRouteAfterAuthentication).toHaveBeenCalledWith(mockQuote, 100);
  });

  it('does not route when status goes from null directly to SUBMITTED (loop guard)', async () => {
    mockIdProofStatus = null;

    const { rerender } = renderWithTheme(<KycWebview />);

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockRouteAfterAuthentication).not.toHaveBeenCalled();

    mockIdProofStatus = 'SUBMITTED';
    rerender(
      <ThemeContext.Provider value={mockTheme}>
        <KycWebview />
      </ThemeContext.Provider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockRouteAfterAuthentication).not.toHaveBeenCalled();
  });
});
