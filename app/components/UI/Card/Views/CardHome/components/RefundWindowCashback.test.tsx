import React from 'react';
import { render } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { useQuery } from '@tanstack/react-query';
import RefundWindowCashback, {
  formatRefundWindowEnd,
  formatRefundWindowUsd,
  RefundWindowCashbackView,
} from './RefundWindowCashback';
import { CardHomeSelectors } from '../CardHome.testIds';
import { strings } from '../../../../../../../locales/i18n';
import type { CardRefundWindowPreview } from '../../../../../../core/Engine/controllers/card-controller/types';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: jest.fn(),
}));
jest.mock('../../../../../../core/Engine', () => ({
  context: { CardController: { getRefundWindowPreview: jest.fn() } },
}));

const mockUseSelector = useSelector as jest.Mock;
const mockUseQuery = useQuery as jest.Mock;

const inWindow: CardRefundWindowPreview = {
  status: 'in_refund_window',
  reason: null,
  refundWindowEndsAt: '2026-12-15T10:00:00.000Z',
  pendingCashbackUsd: '4.50',
  pendingFactCount: 2,
  cashbackRateBps: '300',
  cashbackCapUsd: '30.00',
  estimate: true,
};

describe('RefundWindowCashbackView', () => {
  it('shows the pending amount, the window end and the terms', () => {
    const { getByTestId, getByText } = render(
      <RefundWindowCashbackView preview={inWindow} privacyMode={false} />,
    );

    expect(
      getByTestId(CardHomeSelectors.REFUND_WINDOW_CASHBACK_AMOUNT),
    ).toHaveTextContent(formatRefundWindowUsd('4.50'));
    expect(
      getByText(strings('card.refund_window_cashback.title')),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('card.refund_window_cashback.description', {
          date: formatRefundWindowEnd('2026-12-15T10:00:00.000Z'),
        }),
      ),
    ).toBeOnTheScreen();
    expect(
      getByText(
        strings('card.refund_window_cashback.estimate', {
          rate: '3',
          cap: formatRefundWindowUsd('30.00'),
        }),
      ),
    ).toBeOnTheScreen();
  });

  it('is greyed out and marked disabled', () => {
    const { getByTestId } = render(
      <RefundWindowCashbackView preview={inWindow} privacyMode={false} />,
    );

    const block = getByTestId(CardHomeSelectors.REFUND_WINDOW_CASHBACK);
    expect(block.props.accessibilityState).toStrictEqual({ disabled: true });
    expect(block).toHaveStyle({ opacity: 0.6 });
  });

  it('shows $0.00 before the first purchase', () => {
    const { getByTestId } = render(
      <RefundWindowCashbackView
        preview={{
          ...inWindow,
          pendingCashbackUsd: '0.00',
          pendingFactCount: 0,
        }}
        privacyMode={false}
      />,
    );

    expect(
      getByTestId(CardHomeSelectors.REFUND_WINDOW_CASHBACK_AMOUNT),
    ).toHaveTextContent(formatRefundWindowUsd('0.00'));
  });

  it('masks the amount in privacy mode', () => {
    const { getByTestId } = render(
      <RefundWindowCashbackView preview={inWindow} privacyMode />,
    );

    expect(
      getByTestId(CardHomeSelectors.REFUND_WINDOW_CASHBACK_AMOUNT),
    ).toHaveTextContent('••••••');
  });

  it('falls back to a plain estimate line without readable terms', () => {
    const { getByText } = render(
      <RefundWindowCashbackView
        preview={{ ...inWindow, cashbackRateBps: null, cashbackCapUsd: null }}
        privacyMode={false}
      />,
    );

    expect(
      getByText(strings('card.refund_window_cashback.estimate_no_terms')),
    ).toBeOnTheScreen();
  });
});

describe('RefundWindowCashback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSelector.mockReturnValue(true);
  });

  it('renders the block while card-api says the profile is in the window', () => {
    mockUseQuery.mockReturnValue({ data: inWindow });

    const { getByTestId } = render(
      <RefundWindowCashback privacyMode={false} />,
    );

    expect(
      getByTestId(CardHomeSelectors.REFUND_WINDOW_CASHBACK),
    ).toBeOnTheScreen();
  });

  it.each([
    ['after the window', { ...inWindow, status: 'after_refund_window' }],
    ['not applicable', { ...inWindow, status: 'not_applicable' }],
    ['an error or unreadable body (null)', null],
    ['still loading', undefined],
  ])('renders nothing %s', (_name, data) => {
    mockUseQuery.mockReturnValue({ data });

    const { queryByTestId } = render(
      <RefundWindowCashback privacyMode={false} />,
    );

    expect(
      queryByTestId(CardHomeSelectors.REFUND_WINDOW_CASHBACK),
    ).not.toBeOnTheScreen();
  });

  it('with the flag off, disables the query and renders nothing', () => {
    mockUseSelector.mockReturnValue(false);
    mockUseQuery.mockReturnValue({ data: inWindow });

    const { queryByTestId } = render(
      <RefundWindowCashback privacyMode={false} />,
    );

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
    expect(
      queryByTestId(CardHomeSelectors.REFUND_WINDOW_CASHBACK),
    ).not.toBeOnTheScreen();
  });
});
