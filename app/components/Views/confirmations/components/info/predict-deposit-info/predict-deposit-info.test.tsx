import {
  CHAIN_IDS,
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import React from 'react';
import { render } from '@testing-library/react-native';
import { strings } from '../../../../../../../locales/i18n';
import { POLYGON_PUSD, PREDICT_CURRENCY } from '../../../constants/predict';
import { useAddToken } from '../../../hooks/tokens/useAddToken';
import useNavbar from '../../../hooks/ui/useNavbar';
import { useDefaultPaySelectedSection } from '../../../hooks/pay/useDefaultPaySelectedSection';
import { useParams } from '../../../../../../util/navigation/navUtils';
import { PayWithOption } from '../../confirm/confirm-component';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPayRequiredTokens } from '../../../hooks/pay/useTransactionPayData';
import { useHasInsufficientBalance } from '../../../hooks/useHasInsufficientBalance';
import { useIsGaslessSupported } from '../../../hooks/gas/useIsGaslessSupported';
import { CustomAmountInfo } from '../custom-amount-info';
import { PredictDepositInfo } from './predict-deposit-info';

jest.mock('../../../hooks/ui/useNavbar');
jest.mock('../../../hooks/tokens/useAddToken');
jest.mock('../../../hooks/pay/useDefaultPaySelectedSection');
jest.mock('../../../hooks/transactions/useTransactionMetadataRequest');
jest.mock('../../../hooks/pay/useTransactionPayToken');
jest.mock('../../../hooks/pay/useTransactionPayData');
jest.mock('../../../hooks/useHasInsufficientBalance');
jest.mock('../../../hooks/gas/useIsGaslessSupported');
jest.mock('../../../../../../util/navigation/navUtils', () => ({
  ...jest.requireActual('../../../../../../util/navigation/navUtils'),
  useParams: jest.fn(),
}));
jest.mock('../custom-amount-info', () => ({
  CustomAmountInfo: jest.fn(() => null),
}));

const POLYGON_USDCE_ASSET_ID =
  'eip155:137/erc20:0x2791bca1f2de4661ed88a30c99a7a9449aa84174';
const POLYGON_PUSD_ASSET_ID = `eip155:137/erc20:${POLYGON_PUSD.address.toLowerCase()}`;

describe('PredictDepositInfo', () => {
  const mockUseNavbar = jest.mocked(useNavbar);
  const mockUseAddToken = jest.mocked(useAddToken);
  const mockUseParams = jest.mocked(useParams);
  const mockUseTransactionMetadataRequest = jest.mocked(
    useTransactionMetadataRequest,
  );
  const mockUseTransactionPayToken = jest.mocked(useTransactionPayToken);
  const mockUseTransactionPayRequiredTokens = jest.mocked(
    useTransactionPayRequiredTokens,
  );
  const mockUseHasInsufficientBalance = jest.mocked(useHasInsufficientBalance);
  const mockUseIsGaslessSupported = jest.mocked(useIsGaslessSupported);
  const mockCustomAmountInfo = jest.mocked(CustomAmountInfo);

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseParams.mockReturnValue({});
    mockUseTransactionMetadataRequest.mockReturnValue({
      id: 'predict-tx-1',
      chainId: CHAIN_IDS.POLYGON,
      type: TransactionType.predictDeposit,
      txParams: { from: '0x1111111111111111111111111111111111111111' },
    } as unknown as TransactionMeta);
    mockUseTransactionPayToken.mockReturnValue({
      payToken: { assetId: POLYGON_USDCE_ASSET_ID },
      setPayToken: jest.fn(),
    } as unknown as ReturnType<typeof useTransactionPayToken>);
    mockUseTransactionPayRequiredTokens.mockReturnValue([
      {
        address: POLYGON_PUSD.address,
        chainId: CHAIN_IDS.POLYGON,
        skipIfBalance: false,
      },
    ] as unknown as ReturnType<typeof useTransactionPayRequiredTokens>);
    mockUseHasInsufficientBalance.mockReturnValue({
      hasInsufficientBalance: false,
      nativeCurrency: 'POL',
    });
    mockUseIsGaslessSupported.mockReturnValue({
      isSupported: false,
      isSmartTransaction: false,
      pending: false,
    });
  });

  it('sets navbar title to default predict deposit title', () => {
    render(<PredictDepositInfo />);

    expect(mockUseNavbar).toHaveBeenCalledWith(
      strings('confirm.title.predict_deposit'),
    );
  });

  it('sets navbar title to "Send to Predictions" when payWithOption is MoneyAccount', () => {
    mockUseParams.mockReturnValue({
      payWithOption: PayWithOption.MoneyAccount,
    });

    render(<PredictDepositInfo />);

    expect(mockUseNavbar).toHaveBeenCalledWith(
      strings('predict.send_to_predictions'),
    );
  });

  it('registers Polygon pUSD token', () => {
    render(<PredictDepositInfo />);

    expect(mockUseAddToken).toHaveBeenCalledWith({
      chainId: CHAIN_IDS.POLYGON,
      decimals: POLYGON_PUSD.decimals,
      name: POLYGON_PUSD.name,
      symbol: POLYGON_PUSD.symbol,
      tokenAddress: POLYGON_PUSD.address,
    });
  });

  it('renders CustomAmountInfo with predict currency', () => {
    render(<PredictDepositInfo />);

    expect(mockCustomAmountInfo).toHaveBeenCalledWith(
      expect.objectContaining({ currency: PREDICT_CURRENCY }),
      undefined,
    );
  });

  it('passes hasMax true for a single-transaction bridged deposit', () => {
    render(<PredictDepositInfo />);

    expect(mockCustomAmountInfo).toHaveBeenCalledWith(
      expect.objectContaining({ hasMax: true }),
      undefined,
    );
  });

  it('passes hasMax true for same-token Polygon pUSD when user has sufficient POL', () => {
    mockUseTransactionPayToken.mockReturnValue({
      payToken: { assetId: POLYGON_PUSD_ASSET_ID },
      setPayToken: jest.fn(),
    } as unknown as ReturnType<typeof useTransactionPayToken>);

    render(<PredictDepositInfo />);

    expect(mockCustomAmountInfo).toHaveBeenCalledWith(
      expect.objectContaining({ hasMax: true }),
      undefined,
    );
  });

  it('passes hasMax true for same-token Polygon pUSD with 0 POL when gas is sponsored', () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      id: 'predict-tx-1',
      chainId: CHAIN_IDS.POLYGON,
      type: TransactionType.predictDeposit,
      isGasFeeSponsored: true,
      txParams: { from: '0x1111111111111111111111111111111111111111' },
    } as unknown as TransactionMeta);
    mockUseTransactionPayToken.mockReturnValue({
      payToken: { assetId: POLYGON_PUSD_ASSET_ID },
      setPayToken: jest.fn(),
    } as unknown as ReturnType<typeof useTransactionPayToken>);
    mockUseHasInsufficientBalance.mockReturnValue({
      hasInsufficientBalance: true,
      nativeCurrency: 'POL',
    });
    mockUseIsGaslessSupported.mockReturnValue({
      isSupported: true,
      isSmartTransaction: false,
      pending: false,
    });

    render(<PredictDepositInfo />);

    expect(mockCustomAmountInfo).toHaveBeenCalledWith(
      expect.objectContaining({ hasMax: true }),
      undefined,
    );
  });

  it('passes hasMax false for unsponsored same-token Polygon pUSD when user lacks POL', () => {
    mockUseTransactionPayToken.mockReturnValue({
      payToken: { assetId: POLYGON_PUSD_ASSET_ID },
      setPayToken: jest.fn(),
    } as unknown as ReturnType<typeof useTransactionPayToken>);
    mockUseHasInsufficientBalance.mockReturnValue({
      hasInsufficientBalance: true,
      nativeCurrency: 'POL',
    });

    render(<PredictDepositInfo />);

    expect(mockCustomAmountInfo).toHaveBeenCalledWith(
      expect.objectContaining({ hasMax: false }),
      undefined,
    );
  });

  it('passes hasMax false for multi-transaction predict deposit batches', () => {
    mockUseTransactionMetadataRequest.mockReturnValue({
      id: 'predict-tx-batch',
      chainId: CHAIN_IDS.POLYGON,
      type: TransactionType.predictDeposit,
      txParams: { from: '0x1111111111111111111111111111111111111111' },
      nestedTransactions: [
        { to: POLYGON_PUSD.address, data: '0xa9059cbb' },
        { to: '0x2222222222222222222222222222222222222222', data: '0x1234' },
      ],
    } as unknown as TransactionMeta);

    render(<PredictDepositInfo />);

    expect(mockCustomAmountInfo).toHaveBeenCalledWith(
      expect.objectContaining({ hasMax: false }),
      undefined,
    );
  });

  it('calls useDefaultPaySelectedSection', () => {
    render(<PredictDepositInfo />);

    expect(useDefaultPaySelectedSection).toHaveBeenCalled();
  });
});
