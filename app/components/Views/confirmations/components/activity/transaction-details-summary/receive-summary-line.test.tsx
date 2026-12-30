import React from 'react';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/byte-utils';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../../locales/i18n';
import { useMultichainBlockExplorerTxUrl } from '../../../../../UI/Bridge/hooks/useMultichainBlockExplorerTxUrl';
import { useNetworkName } from '../../../hooks/useNetworkName';
import { POLYGON_PUSD } from '../../../constants/predict';
import { selectBridgeHistoryForAccount } from '../../../../../../selectors/bridgeStatusController';
import { useBridgeTxHistoryData } from '../../../../../../util/bridge/hooks/useBridgeTxHistoryData';
import { useTokenAmount } from '../../../hooks/useTokenAmount';
import { useTransactionDetails } from '../../../hooks/activity/useTransactionDetails';
import { useTokenWithBalance } from '../../../hooks/tokens/useTokenWithBalance';
import { ReceiveSummaryLine } from './receive-summary-line';
import { useAnalytics } from '../../../../../hooks/useAnalytics/useAnalytics';
import { configureUseAnalyticsExternalLinkMock } from '../../../../../../util/test/analyticsMock';
jest.mock('../../../../../UI/Bridge/hooks/useMultichainBlockExplorerTxUrl');
jest.mock('../../../hooks/useNetworkName');
jest.mock('../../../../../../selectors/bridgeStatusController');
jest.mock('../../../../../../util/bridge/hooks/useBridgeTxHistoryData');
jest.mock('../../../hooks/useTokenAmount');
jest.mock('../../../hooks/activity/useTransactionDetails');
jest.mock('../../../hooks/tokens/useTokenWithBalance');
jest.mock('../../../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: jest.fn(),
  }),
}));

function render(transactionMeta: Partial<TransactionMeta>) {
  return renderWithProvider(
    <ReceiveSummaryLine transactionMeta={transactionMeta as TransactionMeta} />,
    {
      state: {
        engine: {
          backgroundState: {
            TransactionController: { transactions: [] },
          },
        },
      },
    },
  );
}

describe('ReceiveSummaryLine', () => {
  const useMultichainBlockExplorerTxUrlMock = jest.mocked(
    useMultichainBlockExplorerTxUrl,
  );
  const useNetworkNameMock = jest.mocked(useNetworkName);

  beforeEach(() => {
    jest.resetAllMocks();

    configureUseAnalyticsExternalLinkMock();

    useMultichainBlockExplorerTxUrlMock.mockReturnValue({
      explorerTxUrl: 'https://explorer.example',
      explorerName: 'Explorer',
    } as ReturnType<typeof useMultichainBlockExplorerTxUrl>);

    useNetworkNameMock.mockReturnValue('Arbitrum');

    jest.mocked(selectBridgeHistoryForAccount).mockReturnValue({});
    jest.mocked(useBridgeTxHistoryData).mockReturnValue({
      bridgeTxHistoryItem: undefined,
      isBridgeComplete: null,
    });
    jest
      .mocked(useTokenAmount)
      .mockReturnValue({} as ReturnType<typeof useTokenAmount>);
    jest.mocked(useTransactionDetails).mockReturnValue({
      transactionMeta: {} as TransactionMeta,
    });
  });

  it('renders perps receive title', () => {
    const { getByText } = render({
      id: 'tx-id',
      chainId: '0x1' as Hex,
      hash: '0x123',
      submittedTime: 1755719285723,
      type: TransactionType.perpsDeposit,
    });

    expect(
      getByText(
        strings('transaction_details.summary_title.bridge_receive', {
          targetSymbol: 'USDC',
          targetChain: 'Hyperliquid',
        }),
      ),
    ).toBeDefined();
  });

  it('renders Lighter perps deposit receive title and uses target chain explorer', () => {
    const { getByText } = render({
      id: 'tx-id',
      chainId: '0x1',
      hash: '0x123',
      submittedTime: 1755719285723,
      type: TransactionType.perpsLighterDeposit,
    });

    expect(
      getByText(
        strings('transaction_details.summary_title.bridge_receive', {
          targetSymbol: 'USDC',
          targetChain: 'Lighter',
        }),
      ),
    ).toBeDefined();
    expect(useMultichainBlockExplorerTxUrlMock).toHaveBeenCalledWith({
      chainId: 1,
      txHash: '0x123',
    });
  });

  it('renders no block explorer button when mUSD conversion hash is 0x0', () => {
    useMultichainBlockExplorerTxUrlMock.mockReturnValue(undefined);

    const { queryByTestId } = render({
      id: 'tx-id',
      chainId: '0x1' as Hex,
      hash: '0x0',
      submittedTime: 1755719285723,
      type: TransactionType.musdConversion,
    });

    expect(queryByTestId('block-explorer-button')).toBeNull();
  });

  it('renders predict deposit receive title', () => {
    const { getByText } = render({
      id: 'tx-id',
      chainId: '0x1' as Hex,
      hash: '0x123',
      submittedTime: 1755719285723,
      type: TransactionType.predictDeposit,
    });

    expect(
      getByText(
        strings('transaction_details.summary_title.bridge_receive', {
          targetSymbol: POLYGON_PUSD.symbol,
          targetChain: 'Arbitrum',
        }),
      ),
    ).toBeDefined();
  });

  it('renders mUSD conversion receive title', () => {
    const { getByText } = render({
      id: 'tx-id',
      chainId: '0x1' as Hex,
      hash: '0x123',
      submittedTime: 1755719285723,
      type: TransactionType.musdConversion,
    });

    expect(
      getByText(
        strings('transaction_details.summary_title.bridge_receive', {
          targetSymbol: 'mUSD',
          targetChain: 'Arbitrum',
        }),
      ),
    ).toBeDefined();
  });

  it('renders loading title when network name is unavailable', () => {
    useNetworkNameMock.mockReturnValue(undefined);

    const { getByText } = render({
      id: 'tx-id',
      chainId: '0x1' as Hex,
      hash: '0x123',
      submittedTime: 1755719285723,
      type: TransactionType.musdConversion,
    });

    expect(
      getByText(
        strings('transaction_details.summary_title.bridge_receive_loading'),
      ),
    ).toBeDefined();
  });

  it('renders predict withdraw title using source token symbol and source network', () => {
    useNetworkNameMock.mockImplementation((chainId?: Hex) =>
      chainId === '0x1' ? 'Ethereum' : 'Polygon',
    );
    jest
      .mocked(useTokenWithBalance)
      .mockReturnValue({ symbol: 'USDC' } as ReturnType<
        typeof useTokenWithBalance
      >);

    const { getByText } = render({
      id: 'tx-id',
      chainId: '0x89' as Hex,
      hash: '0x123',
      submittedTime: 1755719285723,
      type: TransactionType.predictWithdraw,
      metamaskPay: {
        chainId: '0x1' as Hex,
        tokenAddress: '0xabc' as Hex,
      },
    } as Partial<TransactionMeta>);

    expect(
      getByText(
        strings('transaction_details.summary_title.bridge_receive', {
          targetSymbol: 'USDC',
          targetChain: 'Ethereum',
        }),
      ),
    ).toBeDefined();
  });

  it('renders branded mUSD symbol for predict withdraw when registry token at the mUSD address has symbol MUSD', () => {
    useNetworkNameMock.mockImplementation((chainId?: Hex) =>
      chainId === '0x1' ? 'Ethereum' : 'Polygon',
    );
    jest
      .mocked(useTokenWithBalance)
      .mockReturnValue({ symbol: 'MUSD' } as ReturnType<
        typeof useTokenWithBalance
      >);

    const { getByText, queryByText } = render({
      id: 'tx-id',
      chainId: '0x89' as Hex,
      hash: '0x123',
      submittedTime: 1755719285723,
      type: TransactionType.predictWithdraw,
      metamaskPay: {
        chainId: '0x1' as Hex,
        tokenAddress: '0xAcA92E438df0B2401fF60dA7E4337B687a2435DA' as Hex,
      },
    } as Partial<TransactionMeta>);

    expect(
      getByText(
        strings('transaction_details.summary_title.bridge_receive', {
          targetSymbol: 'mUSD',
          targetChain: 'Ethereum',
        }),
      ),
    ).toBeDefined();
    expect(
      queryByText(
        strings('transaction_details.summary_title.bridge_receive', {
          targetSymbol: 'MUSD',
          targetChain: 'Ethereum',
        }),
      ),
    ).toBeNull();
  });

  it.each([
    TransactionType.perpsWithdraw,
    TransactionType.perpsLighterWithdraw,
  ])('renders %s title with mUSD and destination network', (type) => {
    useNetworkNameMock.mockImplementation((chainId?: Hex) =>
      chainId === '0xmonad' ? 'Monad' : 'Arbitrum',
    );

    const { getByText } = render({
      id: 'tx-id',
      chainId: '0xa4b1' as Hex,
      hash: '0x123',
      submittedTime: 1755719285723,
      type,
      metamaskPay: {
        chainId: '0xmonad' as Hex,
        tokenAddress: '0xmusd' as Hex,
      },
    } as Partial<TransactionMeta>);

    expect(
      getByText(
        strings('transaction_details.summary_title.bridge_receive', {
          targetSymbol: 'mUSD',
          targetChain: 'Monad',
        }),
      ),
    ).toBeDefined();
  });
});
