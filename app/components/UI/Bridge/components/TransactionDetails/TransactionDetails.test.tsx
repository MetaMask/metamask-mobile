import { expectedWebviewNavigation } from '../../../../../util/test/expectedWebviewNavigation';
import React from 'react';
import { BridgeTransactionDetails } from './TransactionDetails';
import {
  TransactionMeta,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import Routes from '../../../../../constants/navigation/Routes';
import { renderScreen } from '../../../../../util/test/renderWithProvider';
import { initialState, evmAccountAddress } from '../../_mocks_/initialState';
import { fireEvent } from '@testing-library/react-native';
import { Transaction } from '@metamask/keyring-api';
import { isHardwareAccount } from '../../../../../util/address';
import { FeatureId, StatusTypes } from '@metamask/bridge-controller';
import { SwapBridgeNavigationLocation } from '../../hooks/useSwapBridgeNavigation';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
      goBack: mockGoBack,
    }),
  };
});

jest.mock('../../../../../util/address', () => ({
  ...jest.requireActual('../../../../../util/address'),
  isHardwareAccount: jest.fn(),
}));

const mockGoToSwaps = jest.fn();
const mockUseSwapBridgeNavigation = jest.fn((args: unknown) => ({
  goToSwaps: mockGoToSwaps,
}));
jest.mock('../../hooks/useSwapBridgeNavigation', () => {
  const actual = jest.requireActual('../../hooks/useSwapBridgeNavigation');
  return {
    ...actual,
    useSwapBridgeNavigation: (args: unknown) =>
      mockUseSwapBridgeNavigation(args),
  };
});

const mockIsHardwareAccount = jest.mocked(isHardwareAccount);

describe('BridgeTransactionDetails', () => {
  const mockEVMTx = {
    id: 'test-tx-id',
    chainId: '0x1',
    hash: '0x123',
    networkClientId: 'mainnet',
    time: Date.now(),
    txParams: {
      from: '0x123',
      to: '0x456',
      value: '0x0',
      data: '0x',
    },
    status: TransactionStatus.submitted,
  } as TransactionMeta;

  const mockMultiChainTx = {
    id: 'solana-tx-hash-123', // Must match status.srcChain.txHash
    status: 'confirmed',
    type: 'swap',
    from: [
      {
        address: 'So11111111111111111111111111111111111111112',
        asset: null,
      },
    ],
    to: [
      {
        address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        asset: null,
      },
    ],
    chain: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
    events: [],
    fees: [],
    account: 'pXwSggYaFeUryz86UoCs9ugZ4VWoZ7R1U5CVhxYjL61', // Solana account from initialState
    timestamp: Date.now(),
  } as Transaction;

  const mockState = initialState;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows header with back navigation when bridge history is missing', () => {
    const { getByTestId, getByText } = renderScreen(
      () => (
        <BridgeTransactionDetails
          route={{
            params: {
              evmTxMeta: {
                ...mockEVMTx,
                id: 'missing-bridge-history-id',
                hash: '0xmissing',
              },
            },
          }}
        />
      ),
      {
        name: Routes.BRIDGE.BRIDGE_TRANSACTION_DETAILS,
      },
      { state: mockState },
    );

    expect(getByText('Transaction details')).toBeTruthy();
    fireEvent.press(getByTestId('bridge-transaction-details-back-button'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('navigates back when header back button is pressed', () => {
    const { getByTestId } = renderScreen(
      () => (
        <BridgeTransactionDetails
          route={{ params: { evmTxMeta: mockEVMTx } }}
        />
      ),
      {
        name: Routes.BRIDGE.BRIDGE_TRANSACTION_DETAILS,
      },
      { state: mockState },
    );

    fireEvent.press(getByTestId('bridge-transaction-details-back-button'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('does not show "Paid by MetaMask" when sender is a hardware wallet', () => {
    mockIsHardwareAccount.mockReturnValue(true);

    const hwSponsoredTx = {
      ...mockEVMTx,
      isGasFeeSponsored: true,
      status: TransactionStatus.failed,
    } as TransactionMeta;

    const { queryByTestId } = renderScreen(
      () => (
        <BridgeTransactionDetails
          route={{ params: { evmTxMeta: hwSponsoredTx } }}
        />
      ),
      {
        name: Routes.BRIDGE.BRIDGE_TRANSACTION_DETAILS,
      },
      { state: mockState },
    );

    expect(queryByTestId('paid-by-metamask')).not.toBeOnTheScreen();
  });

  it('does not show "Paid by MetaMask" for a sponsored revoke delegation transaction', () => {
    mockIsHardwareAccount.mockReturnValue(false);

    const sponsoredRevokeDelegationTx = {
      ...mockEVMTx,
      isGasFeeSponsored: true,
      type: TransactionType.revokeDelegation,
    } as TransactionMeta;

    const { queryByTestId } = renderScreen(
      () => (
        <BridgeTransactionDetails
          route={{ params: { evmTxMeta: sponsoredRevokeDelegationTx } }}
        />
      ),
      {
        name: Routes.BRIDGE.BRIDGE_TRANSACTION_DETAILS,
      },
      { state: mockState },
    );

    expect(queryByTestId('paid-by-metamask')).not.toBeOnTheScreen();
  });

  it('renders the layout (You sent/received, Transaction ID, explorer, do-it-again)', () => {
    const { getByText, getByTestId } = renderScreen(
      () => (
        <BridgeTransactionDetails
          route={{ params: { evmTxMeta: mockEVMTx } }}
        />
      ),
      { name: Routes.BRIDGE.BRIDGE_TRANSACTION_DETAILS },
      { state: mockState },
    );

    expect(getByText('You sent')).toBeOnTheScreen();
    expect(getByText('You received')).toBeOnTheScreen();
    expect(getByText('Transaction ID')).toBeOnTheScreen();
    expect(getByText('View on block explorer')).toBeOnTheScreen();
    // Footer CTA is rendered via the shared bottom-pinned template frame.
    expect(
      getByTestId('activity-details-do-it-again-button'),
    ).toBeOnTheScreen();
    // The legacy header title must not render under the redesign.
    expect(() => getByText('Transaction details')).toThrow();
  });

  it('reopens swaps with the previous pair when bridge again is pressed', () => {
    const { getByTestId } = renderScreen(
      () => (
        <BridgeTransactionDetails
          route={{ params: { evmTxMeta: mockEVMTx } }}
        />
      ),
      { name: Routes.BRIDGE.BRIDGE_TRANSACTION_DETAILS },
      { state: mockState },
    );

    expect(mockUseSwapBridgeNavigation).toHaveBeenCalledWith({
      sourcePage: 'BridgeTransactionDetails',
      location: SwapBridgeNavigationLocation.TransactionDetails,
      destToken: expect.objectContaining({
        symbol: 'TOKEN2',
        image: '',
        chainId: '0xa',
        address: '0x456',
      }),
      sourceToken: expect.objectContaining({
        symbol: 'TOKEN1',
        image: '',
        chainId: '0x1',
        address: '0x123',
      }),
    });

    fireEvent.press(getByTestId('activity-details-do-it-again-button'));

    expect(mockGoToSwaps).toHaveBeenCalledWith(
      undefined,
      undefined,
      undefined,
      true,
    );
    expect(mockGoToSwaps).toHaveBeenCalledTimes(1);
  });

  it('opens the legacy block-explorer modal from the single explorer button', () => {
    const { getByTestId } = renderScreen(
      () => (
        <BridgeTransactionDetails
          route={{ params: { evmTxMeta: mockEVMTx } }}
        />
      ),
      { name: Routes.BRIDGE.BRIDGE_TRANSACTION_DETAILS },
      { state: mockState },
    );

    // One "View on block explorer" button that opens the source/destination
    // picker modal (legacy behaviour), not the shared per-chain buttons.
    fireEvent.press(
      getByTestId('bridge-transaction-details-view-block-explorer'),
    );

    expect(mockNavigate).toHaveBeenCalledWith(Routes.BRIDGE.MODALS.ROOT, {
      screen: Routes.BRIDGE.MODALS.TRANSACTION_DETAILS_BLOCK_EXPLORER,
      params: expect.objectContaining({ evmTxMeta: mockEVMTx }),
    });
  });

  it('renders a same-chain non-EVM swap and opens its source explorer directly', () => {
    const { getByText, getByTestId } = renderScreen(
      () => (
        <BridgeTransactionDetails
          route={{ params: { multiChainTx: mockMultiChainTx } }}
        />
      ),
      { name: Routes.BRIDGE.BRIDGE_TRANSACTION_DETAILS },
      { state: mockState },
    );

    expect(getByText('You sent')).toBeOnTheScreen();
    expect(getByText('You received')).toBeOnTheScreen();
    // Same-chain swap -> "Swap again" CTA.
    expect(getByText('Swap again')).toBeOnTheScreen();

    // Swap explorer goes straight to the webview (not the bridge modal).
    fireEvent.press(
      getByTestId('bridge-transaction-details-view-block-explorer'),
    );
    expect(mockNavigate).toHaveBeenCalledWith(
      ...expectedWebviewNavigation({
        url: expect.stringContaining('solana-tx-hash-123'),
      }),
    );
  });

  it('shows "Paid by MetaMask" and the sponsored sent amount for a gas-sponsored bridge', () => {
    mockIsHardwareAccount.mockReturnValue(false);
    const gasSponsoredTx = {
      ...mockEVMTx,
      id: 'gas-sponsored-tx-id',
      isGasFeeSponsored: true,
    } as TransactionMeta;

    const { getByTestId, getByText, queryByText } = renderScreen(
      () => (
        <BridgeTransactionDetails
          route={{ params: { evmTxMeta: gasSponsoredTx } }}
        />
      ),
      { name: Routes.BRIDGE.BRIDGE_TRANSACTION_DETAILS },
      { state: mockState },
    );

    // Sponsored fee shows the "Paid by MetaMask" tag instead of an amount.
    expect(getByTestId('paid-by-metamask')).toBeOnTheScreen();
    // Header reflects the full sponsored amount (1 SEI), not the smaller
    // routed srcTokenAmount (~0.99125 SEI).
    expect(getByText(/1\s*SEI/)).toBeOnTheScreen();
    expect(queryByText(/0\.99/)).toBeNull();
  });

  it('copies the transaction id via the shared copy control', () => {
    const { getByTestId } = renderScreen(
      () => (
        <BridgeTransactionDetails
          route={{ params: { evmTxMeta: mockEVMTx } }}
        />
      ),
      { name: Routes.BRIDGE.BRIDGE_TRANSACTION_DETAILS },
      { state: mockState },
    );

    // Reuses the shared ActivityDetailsTransactionId copy control.
    const copyControl = getByTestId('activity-details-transaction-id-copy');
    expect(copyControl).toBeOnTheScreen();
    fireEvent.press(copyControl);
  });

  it('hides the do-it-again CTA for a 7702 batch sell', () => {
    const batchTxHash = '0xbatchsellhash';
    const batchTxId = 'batch-sell-tx-id';
    const batchId = '0xbatch123' as const;
    const batchSellState = {
      ...mockState,
      engine: {
        ...mockState.engine,
        backgroundState: {
          ...mockState.engine.backgroundState,
          BridgeStatusController: {
            txHistory: {
              [batchTxId]: {
                txMetaId: batchTxId,
                account: evmAccountAddress,
                featureId: FeatureId.BATCH_SELL,
                batchId,
                quote: {
                  requestId: 'batch-request-id',
                  srcChainId: 42161,
                  destChainId: 42161,
                  srcAsset: {
                    chainId: 42161,
                    address: '0xf97f4df75117a78c1a5a0dbb814af92458539fb4',
                    decimals: 18,
                    symbol: 'LINK',
                    name: 'Chainlink',
                  },
                  destAsset: {
                    chainId: 42161,
                    address: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
                    decimals: 6,
                    symbol: 'USDC',
                    name: 'USDC',
                  },
                  srcTokenAmount: '1000000000000000000',
                  destTokenAmount: '5000000',
                },
                status: {
                  status: StatusTypes.COMPLETE,
                  srcChain: { txHash: batchTxHash },
                  destChain: { txHash: '0xdest' },
                },
                startTime: Date.now(),
                estimatedProcessingTimeInSeconds: 0,
              },
              'batch-sell-item-2': {
                txMetaId: 'batch-sell-item-2',
                account: evmAccountAddress,
                featureId: FeatureId.BATCH_SELL,
                batchId,
                quote: {
                  requestId: 'batch-request-id-2',
                  srcChainId: 42161,
                  destChainId: 42161,
                  srcAsset: {
                    chainId: 42161,
                    address: '0xddb46999f8891663a8f2828d25298f70416d7610',
                    decimals: 18,
                    symbol: 'ARB',
                    name: 'Arbitrum',
                  },
                  destAsset: {
                    chainId: 42161,
                    address: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
                    decimals: 6,
                    symbol: 'USDC',
                    name: 'USDC',
                  },
                  srcTokenAmount: '1000000000000000000',
                  destTokenAmount: '3000000',
                },
                status: {
                  status: StatusTypes.COMPLETE,
                  srcChain: { txHash: '0xotherhash' },
                  destChain: { txHash: '0xdest2' },
                },
                startTime: Date.now(),
                estimatedProcessingTimeInSeconds: 0,
              },
            },
          },
        },
      },
    };

    const batchSellTx = {
      id: batchTxId,
      hash: batchTxHash,
      status: TransactionStatus.confirmed,
      chainId: '0xa4b1',
      networkClientId: 'arbitrum',
      time: Date.now(),
      nestedTransactions: [
        { type: TransactionType.swap },
        { type: TransactionType.swapApproval },
      ],
      txParams: {
        to: '0x123',
        from: evmAccountAddress,
        value: '0x0',
        data: '0x',
      },
    } as TransactionMeta;

    const { getByText, queryByTestId } = renderScreen(
      () => (
        <BridgeTransactionDetails
          route={{ params: { evmTxMeta: batchSellTx } }}
        />
      ),
      { name: Routes.BRIDGE.BRIDGE_TRANSACTION_DETAILS },
      { state: batchSellState },
    );

    // Batch hero still renders under the redesign...
    expect(getByText('You swapped')).toBeOnTheScreen();
    // ...but the single-leg "do it again" CTA is suppressed.
    expect(queryByTestId('activity-details-do-it-again-button')).toBeNull();
  });
});
