import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/byte-utils';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../../locales/i18n';
import { useMultichainBlockExplorerTxUrl } from '../../../../../UI/Bridge/hooks/useMultichainBlockExplorerTxUrl';
import Routes from '../../../../../../constants/navigation/Routes';
import { useNetworkName } from '../../../hooks/useNetworkName';
import { useTokenWithBalance } from '../../../hooks/tokens/useTokenWithBalance';
import { selectBridgeHistoryForAccount } from '../../../../../../selectors/bridgeStatusController';
import { useBridgeTxHistoryData } from '../../../../../../util/bridge/hooks/useBridgeTxHistoryData';
import { useTokenAmount } from '../../../hooks/useTokenAmount';
import { useTransactionDetails } from '../../../hooks/activity/useTransactionDetails';
import { SourceHashSummaryLine } from './source-hash-summary-line';
import { useAnalytics } from '../../../../../hooks/useAnalytics/useAnalytics';
import { configureUseAnalyticsExternalLinkMock } from '../../../../../../util/test/analyticsMock';

const mockNavigate = jest.fn();

jest.mock('../../../../../UI/Bridge/hooks/useMultichainBlockExplorerTxUrl');
jest.mock('../../../hooks/useNetworkName');
jest.mock('../../../hooks/tokens/useTokenWithBalance');
jest.mock('../../../../../../selectors/bridgeStatusController');
jest.mock('../../../../../../util/bridge/hooks/useBridgeTxHistoryData');
jest.mock('../../../hooks/useTokenAmount');
jest.mock('../../../hooks/activity/useTransactionDetails');
jest.mock('../../../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
  }),
}));

function render(parentTransaction?: Partial<TransactionMeta>) {
  return renderWithProvider(
    <SourceHashSummaryLine
      parentTransaction={
        (parentTransaction ?? {
          id: 'parent-id',
          chainId: '0x1',
          submittedTime: 1755719285723,
          metamaskPay: {
            tokenAddress: '0x123',
            chainId: '0x1',
          },
        }) as unknown as TransactionMeta
      }
      sourceHash={'0xabc' as Hex}
    />,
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

describe('SourceHashSummaryLine', () => {
  const useMultichainBlockExplorerTxUrlMock = jest.mocked(
    useMultichainBlockExplorerTxUrl,
  );
  const useNetworkNameMock = jest.mocked(useNetworkName);
  const useTokenWithBalanceMock = jest.mocked(useTokenWithBalance);

  beforeEach(() => {
    jest.resetAllMocks();

    configureUseAnalyticsExternalLinkMock();

    useMultichainBlockExplorerTxUrlMock.mockReturnValue({
      explorerTxUrl: 'https://explorer.example',
      explorerName: 'Explorer',
    } as ReturnType<typeof useMultichainBlockExplorerTxUrl>);

    useNetworkNameMock.mockReturnValue('Ethereum');
    useTokenWithBalanceMock.mockReturnValue({ symbol: 'USDC' } as ReturnType<
      typeof useTokenWithBalance
    >);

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

  it('renders send title', () => {
    const { getByText } = render();

    expect(
      getByText(
        strings('transaction_details.summary_title.bridge_send', {
          sourceSymbol: 'USDC',
          sourceChain: 'Ethereum',
        }),
      ),
    ).toBeDefined();
  });

  it('renders branded mUSD symbol when registry token at the mUSD address has symbol MUSD', () => {
    useTokenWithBalanceMock.mockReturnValue({ symbol: 'MUSD' } as ReturnType<
      typeof useTokenWithBalance
    >);

    const { getByText, queryByText } = render({
      id: 'parent-id',
      chainId: '0x1' as Hex,
      submittedTime: 1755719285723,
      metamaskPay: {
        tokenAddress: '0xAcA92E438df0B2401fF60dA7E4337B687a2435DA' as Hex,
        chainId: '0x1' as Hex,
      },
    } as Partial<TransactionMeta>);

    expect(
      getByText(
        strings('transaction_details.summary_title.bridge_send', {
          sourceSymbol: 'mUSD',
          sourceChain: 'Ethereum',
        }),
      ),
    ).toBeDefined();
    expect(
      queryByText(
        strings('transaction_details.summary_title.bridge_send', {
          sourceSymbol: 'MUSD',
          sourceChain: 'Ethereum',
        }),
      ),
    ).toBeNull();
  });

  it('navigates to block explorer when button is pressed', () => {
    const { getByTestId } = render();

    fireEvent.press(getByTestId('block-explorer-button'));

    expect(mockNavigate).toHaveBeenCalledWith(Routes.WEBVIEW.MAIN, {
      screen: Routes.WEBVIEW.SIMPLE,
      params: {
        url: 'https://explorer.example',
        title: 'Explorer',
      },
    });
  });

  it('renders predict-withdraw title with pUSD and target network', () => {
    useNetworkNameMock.mockImplementation((chainId?: Hex) =>
      chainId === '0x89' ? 'Polygon' : 'Ethereum',
    );

    const { getByText } = render({
      id: 'parent-id',
      chainId: '0x89' as Hex,
      submittedTime: 1755719285723,
      type: TransactionType.predictWithdraw,
      metamaskPay: {
        tokenAddress: '0x123' as Hex,
        chainId: '0x1' as Hex,
      },
    } as Partial<TransactionMeta>);

    expect(
      getByText(
        strings('transaction_details.summary_title.predict_withdraw', {
          sourceSymbol: 'pUSD',
          sourceChain: 'Polygon',
        }),
      ),
    ).toBeDefined();
  });

  it.each<[TransactionType, Hex, string]>([
    [TransactionType.perpsWithdraw, '0xa4b1', 'Arbitrum'],
    [TransactionType.perpsLighterWithdraw, '0x1', 'Ethereum'],
  ])(
    'renders %s title with USDC and %s network',
    (type, chainId, networkName) => {
      useNetworkNameMock.mockImplementation((id?: Hex) =>
        id === chainId ? networkName : 'Monad',
      );

      const { getByText } = render({
        id: 'parent-id',
        chainId,
        submittedTime: 1755719285723,
        type,
        metamaskPay: {
          tokenAddress: '0xmusd' as Hex,
          chainId: '0xmonad' as Hex,
        },
      } as Partial<TransactionMeta>);

      expect(
        getByText(
          strings('transaction_details.summary_title.bridge_send', {
            sourceSymbol: 'USDC',
            sourceChain: networkName,
          }),
        ),
      ).toBeDefined();
    },
  );
});
