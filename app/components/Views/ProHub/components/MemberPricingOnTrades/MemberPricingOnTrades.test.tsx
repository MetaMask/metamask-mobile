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

const renderTradeAllowanceRow = (
  item: TradeAllowanceItem,
  benefitsPaused = false,
) => render(<TradeAllowanceRow item={item} benefitsPaused={benefitsPaused} />);

const toRegex = (s: string) =>
  new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

const getFlattenedStyle = (style: unknown) => {
  if (Array.isArray(style)) {
    return Object.assign({}, ...style.filter(Boolean));
  }

  return style;
};

describe('MemberPricingOnTrades row press', () => {
  beforeEach(() => {
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      status: MoneyAccountPlusBenefitsStatus.Ready,
      items: MOCK_TRADE_ALLOWANCES,
      resetsOn: 'Sep 15',
      retry: jest.fn(),
      benefitsPaused: false,
    });
  });

  it('calls onItemPress with the id of the pressed allowance', () => {
    const onItemPress = jest.fn();
    const { getByTestId } = render(
      <MemberPricingOnTrades onItemPress={onItemPress} />,
    );

    fireEvent.press(
      getByTestId(MemberPricingOnTradesTestIds.ROW_LINK('perps')),
    );

    expect(onItemPress).toHaveBeenCalledWith('perps');
  });

  it('does not make a row a button without onItemPress', () => {
    const { getByTestId } = render(<MemberPricingOnTrades />);

    expect(
      getByTestId(MemberPricingOnTradesTestIds.ROW_LINK('swaps')).props
        .accessibilityRole,
    ).toBeUndefined();
  });
});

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

  it('shows no available trades while member pricing is paused', () => {
    mockUseMoneyAccountPlusBenefits.mockReturnValue({
      status: MoneyAccountPlusBenefitsStatus.Ready,
      items: [{ id: 'predict', used: 0, allowance: 1, kind: 'count' }],
      resetsOn: 'Sep 15',
      retry: jest.fn(),
      benefitsPaused: true,
    });

    const { getByTestId } = renderMemberPricingOnTrades();

    expect(
      getByTestId(MemberPricingOnTradesTestIds.VALUE('predict')),
    ).toHaveTextContent('0 / 1 trade');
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

  const getValue = (
    getByTestId: ReturnType<typeof renderTradeAllowanceRow>['getByTestId'],
    id: TradeAllowanceItem['id'] = 'swaps',
  ) => getByTestId(MemberPricingOnTradesTestIds.VALUE(id));

  describe('before any use', () => {
    it('shows the swaps allowance as available with an empty bar', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'swaps',
        used: 0,
        allowance: 500,
        kind: 'currency',
      });

      const value = getValue(getByTestId);

      expect(value).toHaveTextContent('$500 available');
      expect(getFill(getByTestId)).toEqual(
        expect.objectContaining({ width: '0%' }),
      );
    });

    it('shows the perps allowance with a thousands separator', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'perps',
        used: 0,
        allowance: 1000,
        kind: 'currency',
      });

      expect(getValue(getByTestId, 'perps')).toHaveTextContent(
        '$1,000 available',
      );
    });

    it('shows one predict trade as available', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'predict',
        used: 0,
        allowance: 1,
        kind: 'count',
      });

      expect(getValue(getByTestId, 'predict')).toHaveTextContent(
        '1 trade available',
      );
    });

    it('shows several predict trades with the plural label', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'predict',
        used: 0,
        allowance: 3,
        kind: 'count',
      });

      expect(getValue(getByTestId, 'predict')).toHaveTextContent(
        '3 trades available',
      );
    });
  });

  describe('while member pricing is paused', () => {
    it('shows an unused swaps allowance as usage, not as available', () => {
      const { getByTestId } = renderTradeAllowanceRow(
        { id: 'swaps', used: 0, allowance: 500, kind: 'currency' },
        true,
      );

      expect(getValue(getByTestId)).toHaveTextContent('$0.00 / $500.00');
      expect(getValue(getByTestId)).not.toHaveTextContent(/available/);
      expect(getFill(getByTestId)).toEqual(
        expect.objectContaining({ width: '0%' }),
      );
    });

    it('shows an unused predict trade as 0 of 1 trade used', () => {
      const { getByTestId } = renderTradeAllowanceRow(
        { id: 'predict', used: 0, allowance: 1, kind: 'count' },
        true,
      );

      expect(getValue(getByTestId, 'predict')).toHaveTextContent('0 / 1 trade');
      expect(getValue(getByTestId, 'predict')).not.toHaveTextContent(
        /available/,
      );
    });

    it('keeps the used amount of a row that has usage', () => {
      const { getByTestId } = renderTradeAllowanceRow(
        { id: 'swaps', used: 310, allowance: 500, kind: 'currency' },
        true,
      );

      expect(getValue(getByTestId)).toHaveTextContent('$310.00 / $500.00');
    });
  });

  describe('after some use', () => {
    it('shows the used amount out of the allowance and a matching bar', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'swaps',
        used: 310,
        allowance: 500,
        kind: 'currency',
      });

      expect(getValue(getByTestId)).toHaveTextContent('$310.00 / $500.00');
      expect(getValue(getByTestId)).not.toHaveTextContent(/available/);
      expect(getFill(getByTestId)).toEqual(
        expect.objectContaining({ width: '62%' }),
      );
    });

    it('keeps cents on a used amount that is not whole', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'swaps',
        used: 64.34,
        allowance: 500,
        kind: 'currency',
      });

      expect(getValue(getByTestId)).toHaveTextContent('$64.34 / $500.00');
    });

    it('shows used predict trades with the singular label', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'predict',
        used: 1,
        allowance: 1,
        kind: 'count',
      });

      expect(getValue(getByTestId, 'predict')).toHaveTextContent('1 / 1 trade');
    });

    it('shows used predict trades with the plural label', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'predict',
        used: 2,
        allowance: 3,
        kind: 'count',
      });

      expect(getValue(getByTestId, 'predict')).toHaveTextContent(
        '2 / 3 trades',
      );
    });

    it('rounds fractional progress fill width to a whole percent', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'swaps',
        used: 2,
        allowance: 3,
        kind: 'currency',
      });

      expect(getFill(getByTestId)).toEqual(
        expect.objectContaining({ width: '67%' }),
      );
    });

    it('shows a 1% bar when usage is below 1%', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'swaps',
        used: 4.99,
        allowance: 500,
        kind: 'currency',
      });

      expect(getFill(getByTestId)).toEqual(
        expect.objectContaining({ width: '1%' }),
      );
    });

    it('keeps a near-cap meter short of a full bar until it is exhausted', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'swaps',
        used: 999.6,
        allowance: 1000,
        kind: 'currency',
        exhausted: false,
      });

      expect(getFill(getByTestId)).toEqual(
        expect.objectContaining({ width: '99%' }),
      );
    });
  });

  describe('at the allowance', () => {
    it('fills the bar and caps the used label at the allowance', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'swaps',
        used: 600,
        allowance: 500,
        kind: 'currency',
      });

      const progress = getByTestId(
        MemberPricingOnTradesTestIds.PROGRESS('swaps'),
      );

      expect(getValue(getByTestId)).toHaveTextContent('$500.00 / $500.00');
      expect(getFill(getByTestId)).toEqual(
        expect.objectContaining({ width: '100%' }),
      );
      expect(progress.props.accessibilityValue).toEqual({
        min: 0,
        max: 500,
        now: 500,
      });
    });

    it('fills the bar when the meter is exhausted with zero used', () => {
      const { getByTestId } = renderTradeAllowanceRow({
        id: 'swaps',
        used: 0,
        allowance: 500,
        kind: 'currency',
        exhausted: true,
      });

      expect(getValue(getByTestId)).toHaveTextContent('$500.00 / $500.00');
      expect(getFill(getByTestId)).toEqual(
        expect.objectContaining({ width: '100%' }),
      );
    });
  });

  it('exposes progressbar accessibility props with the used amount', () => {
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
      now: 310,
    });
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
