import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import PerpsFundingTransactionView from './PerpsFundingTransactionView';
import { expectedWebviewNavigation } from '../../../../../util/test/expectedWebviewNavigation';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { PerpsTransactionSelectorsIDs } from '../../Perps.testIds';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { createMockUseAnalyticsHook } from '../../../../../util/test/analyticsMock';
import { AnalyticsEventBuilder } from '../../../../../util/analytics/AnalyticsEventBuilder';

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockSetOptions = jest.fn();
const mockGetExplorerUrl = jest.fn();

const mockTransaction = {
  id: '1',
  title: 'Funding Payment',
  timestamp: 1706745600000,
  fundingAmount: {
    feeNumber: 5.25,
    isPositive: true,
    rate: '0.0125%',
  },
};

let mockRouteParams: { transaction?: typeof mockTransaction } = {
  transaction: mockTransaction,
};

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    goBack: mockGoBack,
    navigate: mockNavigate,
    setOptions: mockSetOptions,
  }),
  useRoute: () => ({ params: mockRouteParams }),
}));

jest.mock('../../hooks', () => ({
  usePerpsBlockExplorerUrl: () => ({
    getExplorerUrl: mockGetExplorerUrl,
  }),
}));

jest.mock('../../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: jest.fn(),
}));

jest.mock('../../../../../selectors/multichainAccounts/accounts', () => ({
  selectSelectedInternalAccountByScope: () => () => ({
    address: '0x1234567890123456789012345678901234567890',
    id: 'test-account-id',
    metadata: { name: 'Test Account' },
  }),
}));

describe('PerpsFundingTransactionView', () => {
  const initialState = {
    engine: {
      backgroundState,
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetExplorerUrl.mockReturnValue('https://example.com/explorer');
    mockRouteParams = { transaction: mockTransaction };
    jest.mocked(useAnalytics).mockReturnValue(
      createMockUseAnalyticsHook({
        createEventBuilder: AnalyticsEventBuilder.createEventBuilder,
      }),
    );
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('renders transaction title in header', () => {
    // Arrange & Act
    const { getByText } = renderWithProvider(<PerpsFundingTransactionView />, {
      state: initialState,
    });

    // Assert
    expect(getByText('Funding Payment')).toBeOnTheScreen();
  });

  it('renders date row with formatted date', () => {
    // Arrange & Act
    const { getByText } = renderWithProvider(<PerpsFundingTransactionView />, {
      state: initialState,
    });

    // Assert
    expect(getByText('Date')).toBeOnTheScreen();
  });

  it('renders fee row with amount', () => {
    // Arrange & Act
    const { getByText } = renderWithProvider(<PerpsFundingTransactionView />, {
      state: initialState,
    });

    // Assert
    expect(getByText('Fee')).toBeOnTheScreen();
  });

  it('renders rate row', () => {
    // Arrange & Act
    const { getByText } = renderWithProvider(<PerpsFundingTransactionView />, {
      state: initialState,
    });

    // Assert
    expect(getByText('Rate')).toBeOnTheScreen();
    expect(getByText('0.0125%')).toBeOnTheScreen();
  });

  it('renders scroll view with testID', () => {
    // Arrange & Act
    const { getByTestId } = renderWithProvider(
      <PerpsFundingTransactionView />,
      {
        state: initialState,
      },
    );

    // Assert
    expect(
      getByTestId(PerpsTransactionSelectorsIDs.FUNDING_TRANSACTION_VIEW),
    ).toBeOnTheScreen();
  });

  it('renders view on explorer button', () => {
    // Arrange & Act
    const { getByTestId } = renderWithProvider(
      <PerpsFundingTransactionView />,
      {
        state: initialState,
      },
    );

    // Assert
    expect(
      getByTestId(PerpsTransactionSelectorsIDs.BLOCK_EXPLORER_BUTTON),
    ).toBeOnTheScreen();
  });

  it('navigates to webview when explorer button is pressed', () => {
    // Arrange
    const { getByTestId } = renderWithProvider(
      <PerpsFundingTransactionView />,
      {
        state: initialState,
      },
    );
    const explorerButton = getByTestId(
      PerpsTransactionSelectorsIDs.BLOCK_EXPLORER_BUTTON,
    );

    // Act
    fireEvent.press(explorerButton);

    // Assert
    expect(mockNavigate).toHaveBeenCalledWith(
      ...expectedWebviewNavigation({
        url: 'https://example.com/explorer',
      }),
    );
  });

  it('stays on the transaction when no explorer URL is available', () => {
    mockGetExplorerUrl.mockReturnValue(undefined);
    const { getByTestId } = renderWithProvider(
      <PerpsFundingTransactionView />,
      {
        state: initialState,
      },
    );

    fireEvent.press(
      getByTestId(PerpsTransactionSelectorsIDs.BLOCK_EXPLORER_BUTTON),
    );

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('navigates back when back button is pressed', () => {
    // Arrange
    const { getByTestId } = renderWithProvider(
      <PerpsFundingTransactionView />,
      {
        state: initialState,
      },
    );
    const backButton = getByTestId('button-icon');

    // Act
    fireEvent.press(backButton);

    // Assert
    expect(mockGoBack).toHaveBeenCalled();
  });
});

describe('PerpsFundingTransactionView with missing transaction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = {};
    jest.mocked(useAnalytics).mockReturnValue(
      createMockUseAnalyticsHook({
        createEventBuilder: AnalyticsEventBuilder.createEventBuilder,
      }),
    );
  });

  it('renders not found message when transaction is missing', () => {
    // Arrange
    const initialState = {
      engine: {
        backgroundState: {
          ...backgroundState,
        },
      },
    };

    // Act
    const { getByText } = renderWithProvider(<PerpsFundingTransactionView />, {
      state: initialState,
    });

    // Assert
    expect(getByText('Transaction not found')).toBeOnTheScreen();
  });
});
