import React from 'react';
import { render } from '@testing-library/react-native';
import { PredictWithdrawInfo } from './predict-withdraw-info';
import { useTransactionPayWithdraw } from '../../../hooks/pay/useTransactionPayWithdraw';
import { useDefaultPaySelectedSection } from '../../../hooks/pay/useDefaultPaySelectedSection';
import { CustomAmountInfo } from '../custom-amount-info';

jest.mock('../../../hooks/pay/useTransactionPayWithdraw');
jest.mock('../../../hooks/pay/useDefaultPaySelectedSection');
jest.mock('../../../hooks/ui/useNavbar');
jest.mock('../../../hooks/tokens/useAddToken');
jest.mock('../custom-amount-info', () => ({
  CustomAmountInfo: jest.fn(() => null),
}));
jest.mock(
  '../../predict-confirmations/predict-withdraw-balance/predict-withdraw-balance',
  () => ({
    PredictWithdrawBalance: () => null,
  }),
);

describe('PredictWithdrawInfo', () => {
  const useTransactionPayWithdrawMock = jest.mocked(useTransactionPayWithdraw);
  const CustomAmountInfoMock = jest.mocked(CustomAmountInfo);

  beforeEach(() => {
    jest.clearAllMocks();
    useTransactionPayWithdrawMock.mockReturnValue({
      isWithdraw: true,
      canSelectWithdrawToken: true,
    });
  });

  it('passes hasMax to CustomAmountInfo', () => {
    render(<PredictWithdrawInfo />);

    expect(CustomAmountInfoMock).toHaveBeenCalledWith(
      expect.objectContaining({ hasMax: true }),
      undefined,
    );
  });

  it.each([
    { canSelectWithdrawToken: true, disable: false },
    { canSelectWithdrawToken: false, disable: true },
  ])(
    'passes disable=$disable to useDefaultPaySelectedSection when canSelectWithdrawToken=$canSelectWithdrawToken',
    ({ canSelectWithdrawToken, disable }) => {
      useTransactionPayWithdrawMock.mockReturnValue({
        canSelectWithdrawToken,
        isWithdraw: true,
      });

      render(<PredictWithdrawInfo />);

      expect(useDefaultPaySelectedSection).toHaveBeenCalledWith({ disable });
    },
  );
});
