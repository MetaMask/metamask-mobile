import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import MemberPricingOnTrades from './MemberPricingOnTrades';
import TradeAllowanceRow from './TradeAllowanceRow';
import { MemberPricingOnTradesTestIds } from './MemberPricingOnTrades.testIds';
import {
  MOCK_TRADE_ALLOWANCES,
  type TradeAllowanceItem,
} from '../../ProHub.constants';
import { strings } from '../../../../../../locales/i18n';
import {
  MoneyAccountPlusBenefitsStatus,
  useMoneyAccountPlusBenefits,
} from '../../hooks/useMoneyAccountPlusBenefits';

jest.mock('../../hooks/useMoneyAccountPlusBenefits', () => ({
  ...jest.requireActual('../../hooks/useMoneyAccountPlusBenefits'),
  useMoneyAccountPlusBenefits: jest.fn(),
}));

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({
    style: (..._args: unknown[]) => ({}),
  }),
}));

const mockUseMoneyAccountPlusBenefits = jest.mocked(
  useMoneyAccountPlusBenefits,
);

const renderMemberPricingOnTrades = () => render(<MemberPricingOnTrades />);

const renderTradeAllowanceRow = (item: TradeAllowanceItem) =>
  render(<TradeAllowanceRow item={item} />);

const toRegex = (s: string) =>
  new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

const getFlattenedStyle = (style: unknown) => {
  if (Array.isArray(style)) {
    return Object.assign({}, ...style.filter(Boolean));
  }

  return style;
};

describe('MemberPricingOnTrades', () => {
  beforeEach(() => {
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      status: MoneyAccountPlusBenefitsStatus.Ready,
      items: MOCK_TRADE_ALLOWANCES,
      resetsOn: 'Sep 15',
      retry: jest.fn(),
      benefitsPaused: false,
    });
  });

  it('renders a row and progress bar for each trade allowance', () => {
    const { getByTestId } = renderMemberPricingOnTrades();

    MOCK_TRADE_ALLOWANCES.forEach((item) => {
      const row = getByTestId(MemberPricingOnTradesTestIds.ROW(item.id));
      const progress = getByTestId(
        MemberPricingOnTradesTestIds.PROGRESS(item.id),
      );

      expect(row).toBeOnTheScreen();
      expect(progress).toBeOnTheScreen();
      expect(row).toHaveTextContent(
        toRegex(strings(`pro_hub.member_pricing.${item.id}.label`)),
      );
    });
  });

  it('does not render a reset date under the rows', () => {
    const { queryByText } = renderMemberPricingOnTrades();

    expect(queryByText(/Sep 15/)).toBeNull();
  });

  it('renders skeletons instead of rows while benefits load', () => {
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      status: MoneyAccountPlusBenefitsStatus.Loading,
      items: [],
      resetsOn: undefined,
      retry: jest.fn(),
      benefitsPaused: false,
    });

    const { getByTestId, queryByTestId } = renderMemberPricingOnTrades();

    expect(
      getByTestId(MemberPricingOnTradesTestIds.LOADING_SKELETON),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(MemberPricingOnTradesTestIds.ROW('swaps')),
    ).not.toBeOnTheScreen();
    expect(getByTestId(MemberPricingOnTradesTestIds.SECTION)).toBeOnTheScreen();
  });

  it('renders an error with retry when benefits cannot be loaded', () => {
    const retry = jest.fn();
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      status: MoneyAccountPlusBenefitsStatus.Failed,
      items: [],
      resetsOn: undefined,
      retry,
      benefitsPaused: false,
    });

    const { getByTestId, queryByTestId } = renderMemberPricingOnTrades();

    expect(getByTestId(MemberPricingOnTradesTestIds.ERROR)).toHaveTextContent(
      toRegex(strings('pro_hub.member_pricing.load_error')),
    );
    expect(
      queryByTestId(MemberPricingOnTradesTestIds.ROW('swaps')),
    ).not.toBeOnTheScreen();

    fireEvent.press(getByTestId(MemberPricingOnTradesTestIds.RETRY_BUTTON));

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('explains that pricing starts once a provisional membership is confirmed', () => {
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      status: MoneyAccountPlusBenefitsStatus.Pending,
      items: [],
      resetsOn: undefined,
      retry: jest.fn(),
      benefitsPaused: false,
    });

    const { getByTestId, queryByTestId } = renderMemberPricingOnTrades();

    expect(getByTestId(MemberPricingOnTradesTestIds.PENDING)).toHaveTextContent(
      toRegex(strings('pro_hub.member_pricing.pending_confirmation')),
    );
    expect(getByTestId(MemberPricingOnTradesTestIds.SECTION)).toBeOnTheScreen();
    expect(
      queryByTestId(MemberPricingOnTradesTestIds.RETRY_BUTTON),
    ).not.toBeOnTheScreen();
    expect(
      queryByTestId(MemberPricingOnTradesTestIds.ROW('swaps')),
    ).not.toBeOnTheScreen();
  });

  it('shows paused usage without offering a waiver', () => {
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      status: MoneyAccountPlusBenefitsStatus.Ready,
      items: MOCK_TRADE_ALLOWANCES,
      resetsOn: 'Sep 15',
      retry: jest.fn(),
      benefitsPaused: true,
    });

    const { getByTestId } = renderMemberPricingOnTrades();

    expect(getByTestId(MemberPricingOnTradesTestIds.PAUSED)).toHaveTextContent(
      toRegex(strings('pro_hub.member_pricing.paused')),
    );
    expect(
      getByTestId(MemberPricingOnTradesTestIds.ROW('swaps')),
    ).toBeOnTheScreen();
  });

  it('explains that member pricing is unavailable without offering retry', () => {
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      status: MoneyAccountPlusBenefitsStatus.Unavailable,
      items: [],
      resetsOn: undefined,
      retry: jest.fn(),
      benefitsPaused: false,
    });

    const { getByTestId, queryByTestId } = renderMemberPricingOnTrades();

    expect(
      getByTestId(MemberPricingOnTradesTestIds.UNAVAILABLE),
    ).toHaveTextContent(toRegex(strings('pro_hub.member_pricing.unavailable')));
    expect(getByTestId(MemberPricingOnTradesTestIds.SECTION)).toBeOnTheScreen();
    expect(
      queryByTestId(MemberPricingOnTradesTestIds.RETRY_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('omits a product that was not mapped from benefits', () => {
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      status: MoneyAccountPlusBenefitsStatus.Incomplete,
      items: MOCK_TRADE_ALLOWANCES.filter((item) => item.id !== 'predict'),
      resetsOn: 'Sep 15',
      retry: jest.fn(),
      benefitsPaused: false,
    });

    const { getByTestId, queryByTestId } = renderMemberPricingOnTrades();

    expect(
      getByTestId(MemberPricingOnTradesTestIds.ROW('swaps')),
    ).toBeOnTheScreen();
    expect(
      queryByTestId(MemberPricingOnTradesTestIds.ROW('predict')),
    ).not.toBeOnTheScreen();
  });

  it('hides the section when no trade allowances can be mapped', () => {
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      status: MoneyAccountPlusBenefitsStatus.Empty,
      items: [],
      resetsOn: 'Sep 15',
      retry: jest.fn(),
      benefitsPaused: false,
    });

    const { queryByTestId } = renderMemberPricingOnTrades();

    expect(
      queryByTestId(MemberPricingOnTradesTestIds.SECTION),
    ).not.toBeOnTheScreen();
  });
});

describe('TradeAllowanceRow', () => {
  const getFill = (
    getByTestId: ReturnType<typeof renderTradeAllowanceRow>['getByTestId'],
  ) =>
    getFlattenedStyle(
      getByTestId(MemberPricingOnTradesTestIds.PROGRESS_FILL('swaps')).props
        .style,
    );

  it('shows the full swaps allowance as available at the start', () => {
    const { getByTestId } = renderTradeAllowanceRow({
      id: 'swaps',
      used: 0,
      allowance: 500,
      kind: 'currency',
    });

    const row = getByTestId(MemberPricingOnTradesTestIds.ROW('swaps'));

    expect(row).toHaveTextContent(toRegex('$500 available'));
    expect(row).not.toHaveTextContent(toRegex('/'));
    expect(getFill(getByTestId)).toEqual(
      expect.objectContaining({ width: '100%' }),
    );
  });

  it('shows the full perps allowance with a thousands separator', () => {
    const { getByTestId } = renderTradeAllowanceRow({
      id: 'perps',
      used: 0,
      allowance: 1000,
      kind: 'currency',
    });

    expect(
      getByTestId(MemberPricingOnTradesTestIds.ROW('perps')),
    ).toHaveTextContent(toRegex('$1,000 available'));
  });

  it('shows one predict trade as available at the start', () => {
    const { getByTestId } = renderTradeAllowanceRow({
      id: 'predict',
      used: 0,
      allowance: 1,
      kind: 'count',
    });

    expect(
      getByTestId(MemberPricingOnTradesTestIds.ROW('predict')),
    ).toHaveTextContent(toRegex('1 trade available'));
  });

  it('shows several predict trades with the plural label', () => {
    const { getByTestId } = renderTradeAllowanceRow({
      id: 'predict',
      used: 1,
      allowance: 3,
      kind: 'count',
    });

    expect(
      getByTestId(MemberPricingOnTradesTestIds.ROW('predict')),
    ).toHaveTextContent(toRegex('2 trades available'));
  });

  it('shows the remaining amount and a matching bar after some spend', () => {
    const { getByTestId } = renderTradeAllowanceRow({
      id: 'swaps',
      used: 310,
      allowance: 500,
      kind: 'currency',
    });

    expect(
      getByTestId(MemberPricingOnTradesTestIds.ROW('swaps')),
    ).toHaveTextContent(toRegex('$190 available'));
    expect(getFill(getByTestId)).toEqual(
      expect.objectContaining({ width: '38%' }),
    );
  });

  it('keeps cents when the remaining amount is not a whole number', () => {
    const { getByTestId } = renderTradeAllowanceRow({
      id: 'swaps',
      used: 0.4,
      allowance: 1000,
      kind: 'currency',
    });

    expect(
      getByTestId(MemberPricingOnTradesTestIds.ROW('swaps')),
    ).toHaveTextContent(toRegex('$999.60 available'));
  });

  it('exposes progressbar accessibility props with the remaining amount', () => {
    const { getByTestId } = renderTradeAllowanceRow({
      id: 'swaps',
      used: 310,
      allowance: 500,
      kind: 'currency',
    });

    const progress = getByTestId(
      MemberPricingOnTradesTestIds.PROGRESS('swaps'),
    );

    expect(progress.props.accessibilityRole).toBe('progressbar');
    expect(progress.props.accessibilityLabel).toBe(
      strings('pro_hub.member_pricing.swaps.label'),
    );
    expect(progress.props.accessibilityValue).toEqual({
      min: 0,
      max: 500,
      now: 190,
    });
  });

  it('keeps a bar visible when only a little allowance is left', () => {
    const { getByTestId } = renderTradeAllowanceRow({
      id: 'swaps',
      used: 497,
      allowance: 500,
      kind: 'currency',
    });

    expect(getFill(getByTestId)).toEqual(
      expect.objectContaining({ width: '1%' }),
    );
  });

  it('keeps a bar short of full after a small spend', () => {
    const { getByTestId } = renderTradeAllowanceRow({
      id: 'swaps',
      used: 0.4,
      allowance: 1000,
      kind: 'currency',
    });

    expect(getFill(getByTestId)).toEqual(
      expect.objectContaining({ width: '99%' }),
    );
  });

  it('empties the bar when used has reached the allowance', () => {
    const { getByTestId } = renderTradeAllowanceRow({
      id: 'swaps',
      used: 600,
      allowance: 500,
      kind: 'currency',
    });

    const progress = getByTestId(
      MemberPricingOnTradesTestIds.PROGRESS('swaps'),
    );

    expect(
      getByTestId(MemberPricingOnTradesTestIds.ROW('swaps')),
    ).toHaveTextContent(toRegex('$0 available'));
    expect(getFill(getByTestId)).toEqual(
      expect.objectContaining({ width: '0%' }),
    );
    expect(progress.props.accessibilityValue).toEqual({
      min: 0,
      max: 500,
      now: 0,
    });
  });

  it('empties the bar when the meter is exhausted with zero used', () => {
    const { getByTestId } = renderTradeAllowanceRow({
      id: 'swaps',
      used: 0,
      allowance: 500,
      kind: 'currency',
      exhausted: true,
    });

    expect(
      getByTestId(MemberPricingOnTradesTestIds.ROW('swaps')),
    ).toHaveTextContent(toRegex('$0 available'));
    expect(getFill(getByTestId)).toEqual(
      expect.objectContaining({ width: '0%' }),
    );
  });

  it('does not render footnote text under the bar', () => {
    const { getByTestId } = renderTradeAllowanceRow({
      id: 'swaps',
      used: 0,
      allowance: 500,
      kind: 'currency',
    });

    expect(
      getByTestId(MemberPricingOnTradesTestIds.ROW('swaps')),
    ).not.toHaveTextContent(toRegex('resets monthly'));
  });
});
