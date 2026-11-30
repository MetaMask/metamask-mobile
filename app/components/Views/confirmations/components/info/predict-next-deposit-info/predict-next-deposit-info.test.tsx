import React from 'react';
import { render } from '@testing-library/react-native';
import { strings } from '../../../../../../../locales/i18n';
import {
  BASE_CHAIN_ID,
  BASE_USDC,
  PREDICT_CURRENCY,
} from '../../../constants/predict';
import { useAddToken } from '../../../hooks/tokens/useAddToken';
import useNavbar from '../../../hooks/ui/useNavbar';
import { CustomAmountInfo } from '../custom-amount-info';
import { PredictNextDepositInfo } from './predict-next-deposit-info';

jest.mock('../../../hooks/ui/useNavbar');
jest.mock('../../../hooks/tokens/useAddToken');
jest.mock('../custom-amount-info', () => ({
  CustomAmountInfo: jest.fn(() => null),
}));

describe('PredictNextDepositInfo', () => {
  const mockUseNavbar = jest.mocked(useNavbar);
  const mockUseAddToken = jest.mocked(useAddToken);
  const mockCustomAmountInfo = jest.mocked(CustomAmountInfo);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sets navbar title to predict next deposit title', () => {
    render(<PredictNextDepositInfo />);

    expect(mockUseNavbar).toHaveBeenCalledWith(
      strings('predict_next.deposit.title'),
    );
  });

  it('registers Base mainnet USDC token', () => {
    render(<PredictNextDepositInfo />);

    expect(mockUseAddToken).toHaveBeenCalledWith({
      chainId: BASE_CHAIN_ID,
      decimals: BASE_USDC.decimals,
      name: BASE_USDC.name,
      symbol: BASE_USDC.symbol,
      tokenAddress: BASE_USDC.address,
    });
  });

  it('renders CustomAmountInfo with usd currency and without hasMax', () => {
    render(<PredictNextDepositInfo />);

    const [props] = mockCustomAmountInfo.mock.calls[0];
    expect(props).toStrictEqual({
      currency: PREDICT_CURRENCY,
      hidePayTokenAmount: true,
    });
    expect(props.hasMax).toBeUndefined();
  });
});
