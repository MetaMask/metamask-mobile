import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import type { QuoteErrorInfo } from '@metamask/transaction-pay-controller';
import { NoQuoteAlert } from './no-quote-alert';
import { strings } from '../../../../../../../locales/i18n';
import { usePayAlternativeAssetLabel } from '../../../hooks/pay/usePayAlternativeAssetLabel';

jest.mock('../../../hooks/pay/usePayAlternativeAssetLabel');

const ALTERNATIVE_ASSET_MOCK =
  'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

const DETAIL_MOCK = ['reason: INSUFFICIENT_BALANCE', 'required: 100 USDC'];
const MESSAGE_MOCK = 'No quotes available for this route';
const COLLAPSED_MESSAGE = strings('alert_system.no_pay_token_quotes.message');

function createError(overrides?: Partial<QuoteErrorInfo>): QuoteErrorInfo {
  return {
    detail: DETAIL_MOCK,
    ...overrides,
  } as QuoteErrorInfo;
}

/**
 * Builds an `amount-too-low` error.
 *
 * TODO: The reason is not in the published `@metamask/transaction-pay-controller`
 * until MetaMask/core#11779 is released. Use `createError({ reason })` then.
 *
 * @returns A quote error with the `amount-too-low` reason.
 */
function createAmountTooLowError(): QuoteErrorInfo {
  return {
    ...createError(),
    reason: 'amount-too-low',
  } as unknown as QuoteErrorInfo;
}

/**
 * Builds an `amount-too-high` error.
 *
 * TODO: The reason and its fields are not in the published
 * `@metamask/transaction-pay-controller` until MetaMask/core#11932 is released.
 * Use `createError({ reason, ... })` then.
 *
 * @param fields - Optional fields of the error.
 * @param fields.alternativeSourceAssets - Alternative source assets.
 * @param fields.maxAmountUsd - Max USD value of a single quote.
 * @returns A quote error with the `amount-too-high` reason.
 */
function createAmountTooHighError(fields?: {
  alternativeSourceAssets?: string[];
  maxAmountUsd?: number;
}): QuoteErrorInfo {
  return {
    ...createError(),
    ...fields,
    reason: 'amount-too-high',
  } as unknown as QuoteErrorInfo;
}

function tap(target: Parameters<typeof fireEvent.press>[0], times: number) {
  for (let i = 0; i < times; i++) {
    fireEvent.press(target);
  }
}

describe('NoQuoteAlert', () => {
  const usePayAlternativeAssetLabelMock = jest.mocked(
    usePayAlternativeAssetLabel,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    usePayAlternativeAssetLabelMock.mockReturnValue({});
  });

  it('renders the generic collapsed message by default', () => {
    const { getByText, queryByText } = render(
      <NoQuoteAlert error={createError()} />,
    );

    expect(getByText(COLLAPSED_MESSAGE)).toBeDefined();
    DETAIL_MOCK.forEach((row) => {
      expect(queryByText(row)).toBeNull();
    });
  });

  it('renders the insufficient balance collapsed message for that reason', () => {
    const insufficientMessage = strings(
      'alert_system.insufficient_pay_method_balance.message',
    );

    const { getByText, queryByText } = render(
      <NoQuoteAlert
        error={createError({ reason: 'insufficient-source-balance' })}
      />,
    );

    expect(getByText(insufficientMessage)).toBeDefined();
    expect(queryByText(COLLAPSED_MESSAGE)).toBeNull();
  });

  it('renders the amount too low collapsed message for that reason', () => {
    const amountTooLowMessage = strings(
      'alert_system.pay_amount_too_low.message',
    );

    const { getByText, queryByText } = render(
      <NoQuoteAlert error={createAmountTooLowError()} />,
    );

    expect(getByText(amountTooLowMessage)).toBeDefined();
    expect(queryByText(COLLAPSED_MESSAGE)).toBeNull();
  });

  it('renders the amount too high message with alternative if max amount and alternative resolve', () => {
    usePayAlternativeAssetLabelMock.mockReturnValue({
      chainName: 'Ethereum',
      symbol: 'USDC',
    });

    const { getByText } = render(
      <NoQuoteAlert
        error={createAmountTooHighError({
          alternativeSourceAssets: [ALTERNATIVE_ASSET_MOCK],
          maxAmountUsd: 500000,
        })}
      />,
    );

    expect(
      getByText(
        strings('alert_system.pay_amount_too_high.message_with_alternative', {
          amount: '$500,000',
          chain: 'Ethereum',
          token: 'USDC',
        }),
      ),
    ).toBeDefined();
    expect(usePayAlternativeAssetLabelMock).toHaveBeenCalledWith(
      ALTERNATIVE_ASSET_MOCK,
    );
  });

  it('renders the max deposit message for amount too high if alternative does not resolve', () => {
    usePayAlternativeAssetLabelMock.mockReturnValue({ symbol: 'USDC' });

    const { getByText } = render(
      <NoQuoteAlert
        error={createAmountTooHighError({
          alternativeSourceAssets: [ALTERNATIVE_ASSET_MOCK],
          maxAmountUsd: 500000,
        })}
      />,
    );

    expect(
      getByText(
        strings('alert_system.deposit_limit.title', { amount: '$500,000' }),
      ),
    ).toBeDefined();
  });

  it('renders the max deposit message for amount too high if no alternative', () => {
    const { getByText } = render(
      <NoQuoteAlert error={createAmountTooHighError({ maxAmountUsd: 1000 })} />,
    );

    expect(
      getByText(
        strings('alert_system.deposit_limit.title', { amount: '$1,000' }),
      ),
    ).toBeDefined();
    expect(usePayAlternativeAssetLabelMock).toHaveBeenCalledWith(undefined);
  });

  it('renders the amount too high message if no max amount', () => {
    usePayAlternativeAssetLabelMock.mockReturnValue({
      chainName: 'Ethereum',
      symbol: 'USDC',
    });

    const { getByText, queryByText } = render(
      <NoQuoteAlert
        error={createAmountTooHighError({
          alternativeSourceAssets: [ALTERNATIVE_ASSET_MOCK],
        })}
      />,
    );

    expect(
      getByText(strings('alert_system.pay_amount_too_high.message')),
    ).toBeDefined();
    expect(queryByText(COLLAPSED_MESSAGE)).toBeNull();
  });

  it('ignores alternative source assets for other reasons', () => {
    const { getByText } = render(
      <NoQuoteAlert
        error={
          {
            ...createError(),
            alternativeSourceAssets: [ALTERNATIVE_ASSET_MOCK],
            maxAmountUsd: 500000,
          } as unknown as QuoteErrorInfo
        }
      />,
    );

    expect(getByText(COLLAPSED_MESSAGE)).toBeDefined();
    expect(usePayAlternativeAssetLabelMock).toHaveBeenCalledWith(undefined);
  });

  it('does not expand after a single tap', () => {
    const { getByTestId, getByText, queryByText } = render(
      <NoQuoteAlert error={createError()} />,
    );

    tap(getByTestId('no-quote-alert'), 1);

    expect(getByText(COLLAPSED_MESSAGE)).toBeDefined();
    DETAIL_MOCK.forEach((row) => {
      expect(queryByText(row)).toBeNull();
    });
  });

  it('expands to show the collapsed message and detail rows after two taps', () => {
    const { getByTestId, getByText } = render(
      <NoQuoteAlert error={createError()} />,
    );

    tap(getByTestId('no-quote-alert'), 2);

    expect(getByText(COLLAPSED_MESSAGE)).toBeDefined();
    DETAIL_MOCK.forEach((row) => {
      expect(getByText(row)).toBeDefined();
    });
  });

  it('collapses again after another two taps', () => {
    const { getByTestId, getByText, queryByText } = render(
      <NoQuoteAlert error={createError()} />,
    );

    const pressable = getByTestId('no-quote-alert');

    tap(pressable, 2);
    DETAIL_MOCK.forEach((row) => {
      expect(getByText(row)).toBeDefined();
    });

    tap(pressable, 2);
    expect(getByText(COLLAPSED_MESSAGE)).toBeDefined();
    DETAIL_MOCK.forEach((row) => {
      expect(queryByText(row)).toBeNull();
    });
  });

  it('hides the error message until expanded', () => {
    const { queryByText } = render(
      <NoQuoteAlert error={createError({ message: MESSAGE_MOCK })} />,
    );

    expect(queryByText(MESSAGE_MOCK)).toBeNull();
  });

  it('shows the error message alongside detail rows when expanded', () => {
    const { getByTestId, getByText } = render(
      <NoQuoteAlert error={createError({ message: MESSAGE_MOCK })} />,
    );

    tap(getByTestId('no-quote-alert'), 2);

    expect(getByText(MESSAGE_MOCK)).toBeDefined();
    DETAIL_MOCK.forEach((row) => {
      expect(getByText(row)).toBeDefined();
    });
  });

  it('renders the error message before the detail rows', () => {
    const { getByTestId, toJSON } = render(
      <NoQuoteAlert error={createError({ message: MESSAGE_MOCK })} />,
    );

    tap(getByTestId('no-quote-alert'), 2);

    const tree = JSON.stringify(toJSON());
    const messageIndex = tree.indexOf(MESSAGE_MOCK);
    const detailIndex = tree.indexOf(DETAIL_MOCK[0]);

    expect(messageIndex).toBeGreaterThan(-1);
    expect(detailIndex).toBeGreaterThan(-1);
    expect(messageIndex).toBeLessThan(detailIndex);
  });

  it('shows the error message when expanded with no detail rows', () => {
    const { getByTestId, getByText } = render(
      <NoQuoteAlert
        error={createError({ detail: undefined, message: MESSAGE_MOCK })}
      />,
    );

    tap(getByTestId('no-quote-alert'), 2);

    expect(getByText(COLLAPSED_MESSAGE)).toBeDefined();
    expect(getByText(MESSAGE_MOCK)).toBeDefined();
  });

  it('shows only the collapsed message when detail is empty', () => {
    const { getByTestId, getByText } = render(
      <NoQuoteAlert error={createError({ detail: [] })} />,
    );

    tap(getByTestId('no-quote-alert'), 2);

    expect(getByText(COLLAPSED_MESSAGE)).toBeDefined();
  });

  it('shows only the collapsed message when detail is undefined', () => {
    const { getByTestId, getByText } = render(
      <NoQuoteAlert error={createError({ detail: undefined })} />,
    );

    tap(getByTestId('no-quote-alert'), 2);

    expect(getByText(COLLAPSED_MESSAGE)).toBeDefined();
  });
});
