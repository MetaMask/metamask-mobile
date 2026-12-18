import React from 'react';
import { fireEvent } from '@testing-library/react-native';
import { merge } from 'lodash';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { CustomAmountBuy, getBuyMessage } from './custom-amount-buy';
import { simpleSendTransactionControllerMock } from '../../../__mocks__/controllers/transaction-controller-mock';
import { transactionApprovalControllerMock } from '../../../__mocks__/controllers/approval-controller-mock';
import { otherControllersMock } from '../../../__mocks__/controllers/other-controllers-mock';
import { useRampNavigation } from '../../../../../UI/Ramp/hooks/useRampNavigation';
import { useTransactionPayRequiredTokens } from '../../../hooks/pay/useTransactionPayData';
import { strings } from '../../../../../../../locales/i18n';
import Logger from '../../../../../../util/Logger';
import {
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { TransactionPayRequiredToken } from '@metamask/transaction-pay-controller';
import { getNativeTokenAddress } from '@metamask/assets-controllers';
import { Hex } from '@metamask/byte-utils';

jest.mock('../../../../../UI/Ramp/hooks/useRampNavigation');
jest.mock('../../../hooks/pay/useTransactionPayData');

type GoToBuy = ReturnType<typeof useRampNavigation>['goToBuy'];

const mockGoToBuy: jest.MockedFunction<GoToBuy> = jest.fn();

const TOKEN_ADDRESS_MOCK = '0x123' as Hex;
const CHAIN_ID_MOCK = '0x1' as Hex;

function render() {
  return renderWithProvider(<CustomAmountBuy />, {
    state: merge(
      {},
      simpleSendTransactionControllerMock,
      transactionApprovalControllerMock,
      otherControllersMock,
    ),
  });
}

describe('CustomAmountBuy', () => {
  const useRampNavigationMock = jest.mocked(useRampNavigation);
  const useTransactionPayRequiredTokensMock = jest.mocked(
    useTransactionPayRequiredTokens,
  );

  beforeEach(() => {
    jest.resetAllMocks();

    mockGoToBuy.mockResolvedValue(undefined);

    useRampNavigationMock.mockReturnValue({
      goToAggregator: jest.fn(),
      goToBuy: mockGoToBuy,
      goToSell: jest.fn(),
    });

    useTransactionPayRequiredTokensMock.mockReturnValue([]);
  });

  it('renders without crashing', () => {
    const { getByText } = render();

    expect(
      getByText(strings('confirm.custom_amount.buy_button')),
    ).toBeDefined();
  });

  it('renders the buy button text', () => {
    const { getByText } = render();

    expect(
      getByText(strings('confirm.custom_amount.buy_button')),
    ).toBeOnTheScreen();
  });

  it('calls goToBuy with the first EVM non-native required token assetId when the buy button is pressed', () => {
    useTransactionPayRequiredTokensMock.mockReturnValue([
      { address: '0xabc', assetId: 'solana:mainnet/token:abc' },
      {
        address: getNativeTokenAddress(CHAIN_ID_MOCK),
        chainId: CHAIN_ID_MOCK,
      },
      {
        address: TOKEN_ADDRESS_MOCK,
        chainId: CHAIN_ID_MOCK,
      },
    ] as TransactionPayRequiredToken[]);

    const { getByText } = render();

    fireEvent.press(getByText(strings('confirm.custom_amount.buy_button')));

    expect(mockGoToBuy).toHaveBeenCalledTimes(1);
    expect(mockGoToBuy).toHaveBeenCalledWith(
      {
        assetId: 'eip155:1/erc20:0x123',
      },
      { surface: 'confirmation' },
    );
  });

  it('opens token selection when no non-native required token is available', () => {
    useTransactionPayRequiredTokensMock.mockReturnValue([
      {
        address: getNativeTokenAddress(CHAIN_ID_MOCK),
        chainId: CHAIN_ID_MOCK,
      },
    ] as TransactionPayRequiredToken[]);

    const { getByText } = render();

    fireEvent.press(getByText(strings('confirm.custom_amount.buy_button')));

    expect(mockGoToBuy).toHaveBeenCalledTimes(1);
    expect(mockGoToBuy).toHaveBeenCalledWith(undefined, {
      surface: 'confirmation',
    });
  });

  it('opens token selection when required tokens are empty', () => {
    const { getByText } = render();

    fireEvent.press(getByText(strings('confirm.custom_amount.buy_button')));

    expect(mockGoToBuy).toHaveBeenCalledTimes(1);
    expect(mockGoToBuy).toHaveBeenCalledWith(undefined, {
      surface: 'confirmation',
    });
  });

  it('logs an error when goToBuy rejects', async () => {
    const error = new Error('navigation failed');
    const loggerErrorSpy = jest.spyOn(Logger, 'error').mockImplementation();
    mockGoToBuy.mockRejectedValueOnce(error);

    const { getByText } = render();

    fireEvent.press(getByText(strings('confirm.custom_amount.buy_button')));

    await Promise.resolve();

    expect(loggerErrorSpy).toHaveBeenCalledWith(
      error,
      'CustomAmountBuy: failed to open buy',
    );
  });

  it('wraps non-Error rejections when logging goToBuy failures', async () => {
    const loggerErrorSpy = jest.spyOn(Logger, 'error').mockImplementation();
    mockGoToBuy.mockRejectedValueOnce('navigation failed');

    const { getByText } = render();

    fireEvent.press(getByText(strings('confirm.custom_amount.buy_button')));

    await Promise.resolve();

    expect(loggerErrorSpy).toHaveBeenCalledWith(
      new Error('navigation failed'),
      'CustomAmountBuy: failed to open buy',
    );
  });
});

describe('getBuyMessage', () => {
  it('returns the perps buy message for a perps deposit', () => {
    expect(
      getBuyMessage({ type: TransactionType.perpsDeposit } as TransactionMeta),
    ).toBe(strings('confirm.custom_amount.buy_perps'));
  });

  it('returns the perps buy message for a Lighter perps deposit', () => {
    expect(
      getBuyMessage({
        type: TransactionType.perpsLighterDeposit,
      } as TransactionMeta),
    ).toBe(strings('confirm.custom_amount.buy_perps'));
  });

  it('returns the predict buy message for a predict deposit', () => {
    expect(
      getBuyMessage({
        type: TransactionType.predictDeposit,
      } as TransactionMeta),
    ).toBe(strings('confirm.custom_amount.buy_predict'));
  });

  it('returns undefined for other transaction types', () => {
    expect(
      getBuyMessage({
        type: TransactionType.contractInteraction,
      } as TransactionMeta),
    ).toBeUndefined();
  });

  it('returns undefined when no transaction metadata', () => {
    expect(getBuyMessage(undefined)).toBeUndefined();
  });
});
