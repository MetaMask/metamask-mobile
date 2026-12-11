import React from 'react';
import { screen, fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { mockTheme } from '../../../../../util/theme';
import PredictPositionDetail from './PredictPositionDetail';
import {
  type PredictPosition as PredictPositionType,
  type PredictMarket,
  PredictMarketStatus,
  PredictPositionStatus,
  Recurrence,
} from '../../types';
import { PredictMarketDetailsSelectorsIDs } from '../../Predict.testIds';

import { POLYMARKET_PROVIDER_ID } from '../../providers/polymarket/constants';

jest.mock('../../../../../../locales/i18n', () => ({
  locale: 'en',
  strings: (key: string, vars?: Record<string, string | number>) => {
    switch (key) {
      case 'predict.market_details.won':
        return 'Won';
      case 'predict.market_details.lost':
        return 'Lost';
      case 'predict.cash_out':
        return 'Cash out';
      case 'predict.position_info':
        return `${vars?.initialValue} on ${vars?.outcome} to win ${vars?.shares}`;
      default:
        return key;
    }
  },
}));

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({ navigate: jest.fn() }),
  };
});

jest.mock('../../hooks/usePredictPositions', () => ({
  usePredictPositions: jest.fn(() => ({
    data: [],
    refetch: jest.fn(),
    isLoading: false,
    isRefetching: false,
    error: null,
  })),
}));

const mockUsePredictOrderPreview = jest.fn();
jest.mock('../../hooks/usePredictOrderPreview', () => ({
  usePredictOrderPreview: (...args: unknown[]) =>
    mockUsePredictOrderPreview(...args),
}));

const mockOnCashOut = jest.fn();
jest.mock('../../hooks/usePredictCashOut', () => ({
  usePredictCashOut: () => ({ onCashOut: mockOnCashOut }),
}));

const basePosition: PredictPositionType = {
  id: 'pos-1',
  providerId: POLYMARKET_PROVIDER_ID,
  marketId: 'market-1',
  outcomeId: 'outcome-1',
  outcomeTokenId: '0',
  icon: 'https://example.com/icon.png',
  title: 'Will ETF be approved?',
  outcome: 'Yes',
  outcomeIndex: 0,
  amount: 10,
  price: 0.67,
  status: PredictPositionStatus.OPEN,
  size: 10,
  cashPnl: 6.48,
  percentPnl: 5.25,
  initialValue: 123.45,
  currentValue: 129.93, // currentValue = initialValue * (1 + percentPnl/100) = 123.45 * 1.0525
  avgPrice: 0.34,
  claimable: false,
  endDate: '2025-12-31T00:00:00Z',
};

const baseMarket: PredictMarket = {
  id: 'market-1',
  providerId: POLYMARKET_PROVIDER_ID,
  slug: 'will-etf-be-approved',
  title: 'Will ETF be approved?',
  description: 'Test market',
  endDate: '2025-12-31T00:00:00Z',
  image: 'https://example.com/market.png',
  status: 'open',
  recurrence: Recurrence.NONE,
  category: 'crypto',
  tags: [],
  outcomes: [
    {
      id: 'outcome-1',
      providerId: POLYMARKET_PROVIDER_ID,
      marketId: 'market-1',
      title: 'Yes',
      description: 'Yes outcome',
      image: 'https://example.com/yes.png',
      status: 'open',
      tokens: [{ id: '0', title: 'Yes', price: 0.34 }],
      volume: 1000,
      groupItemTitle: 'Group',
    },
    {
      id: 'outcome-2',
      providerId: POLYMARKET_PROVIDER_ID,
      marketId: 'market-1',
      title: 'No',
      description: 'No outcome',
      image: 'https://example.com/no.png',
      status: 'open',
      tokens: [{ id: '1', title: 'No', price: 0.66 }],
      volume: 1000,
      groupItemTitle: 'Group',
    },
  ],
  liquidity: 100000,
  volume: 200000,
};

const createState = (privacyMode = false) => ({
  engine: {
    backgroundState: {
      ...backgroundState,
      PreferencesController: {
        ...backgroundState.PreferencesController,
        privacyMode,
      },
    },
  },
});

const renderComponent = (
  overrides?: Partial<PredictPositionType>,
  marketOverrides?: Partial<PredictMarket>,
  marketStatus: PredictMarketStatus = PredictMarketStatus.OPEN,
  privacyMode = false,
) => {
  const position: PredictPositionType = {
    ...basePosition,
    ...overrides,
  } as PredictPositionType;
  const market: PredictMarket = {
    ...baseMarket,
    ...marketOverrides,
  } as PredictMarket;

  return renderWithProvider(
    <PredictPositionDetail
      position={position}
      market={market}
      marketStatus={marketStatus}
    />,
    { state: createState(privacyMode) },
  );
};

describe('PredictPositionDetail', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockOnCashOut.mockClear();
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
  });

  it('renders open position with current value, percent change and cash out', () => {
    renderComponent();

    expect(screen.getByText('Group')).toBeOnTheScreen();
    expect(
      screen.getByText('$123.45 on Yes to win $10', { exact: false }),
    ).toBeOnTheScreen();

    expect(screen.getByText('$129.93')).toBeOnTheScreen();
    expect(screen.getByText('5.25%')).toBeOnTheScreen();
    expect(screen.getByText('Cash out')).toBeOnTheScreen();
  });

  it('hides open position monetary values when privacy mode is enabled', () => {
    renderComponent(undefined, undefined, undefined, true);

    expect(screen.queryByText('$123.45 on Yes to win $10')).toBeNull();
    expect(screen.queryByText('$129.93')).toBeNull();
    expect(screen.queryByText('5.25%')).toBeNull();
    expect(screen.getByText('••••••••••••')).toBeOnTheScreen();
    expect(screen.getAllByText('••••••').length).toBeGreaterThanOrEqual(2);
  });

  it.each([
    {
      currentValue: 80,
      initialValue: 100,
      expected: '-20%',
      expectedColor: mockTheme.colors.error.default,
    },
    {
      currentValue: 100,
      initialValue: 100,
      expected: '0%',
      expectedColor: mockTheme.colors.success.default,
    },
    {
      currentValue: 110,
      initialValue: 100,
      expected: '10%',
      expectedColor: mockTheme.colors.success.default,
    },
  ])(
    'formats percent PnL excluding fees for currentValue $currentValue',
    ({ currentValue, initialValue, expected, expectedColor }) => {
      renderComponent({ initialValue, currentValue });

      const pnlText = screen.getByText(expected);
      expect(pnlText).toBeOnTheScreen();
      expect(pnlText).toHaveStyle({ color: expectedColor });
    },
  );

  it('shows an unmoved position at its gross value with 0% PnL', () => {
    renderComponent({ initialValue: 25, currentValue: 25 });

    expect(screen.getByText('$25')).toBeOnTheScreen();
    expect(screen.getByText('0%')).toHaveStyle({
      color: mockTheme.colors.success.default,
    });
  });

  it('does not fetch a SELL order preview', () => {
    renderComponent();

    expect(mockUsePredictOrderPreview).not.toHaveBeenCalled();
  });

  it('renders initial value line and avgPrice cents', () => {
    renderComponent({
      initialValue: 50,
      outcome: 'No',
      avgPrice: 0.7,
      outcomeId: 'outcome-2',
      outcomeTokenId: '1',
    });

    expect(screen.getByText('Group')).toBeOnTheScreen();
    expect(
      screen.getByText('$50 on No to win $10', { exact: false }),
    ).toBeOnTheScreen();
  });

  it('renders won result with current value when market is closed and percent positive', () => {
    renderComponent(
      { percentPnl: 12.34, currentValue: 500 },
      { status: 'closed' },
      PredictMarketStatus.CLOSED,
    );

    expect(screen.getByText('Won $500')).toBeOnTheScreen();
    expect(screen.queryByText('305.02%')).toBeNull();
    expect(screen.queryByText('Cash out')).toBeNull();
  });

  it('hides won or lost text amount when privacy mode is enabled', () => {
    renderComponent(
      { percentPnl: 12.34, currentValue: 500 },
      { status: 'closed' },
      PredictMarketStatus.CLOSED,
      true,
    );

    expect(screen.queryByText('Won $500')).toBeNull();
    expect(screen.getByText('•••••••••')).toBeOnTheScreen();
  });

  it('renders lost result with initial value when market is closed and percent not positive', () => {
    renderComponent(
      { percentPnl: 0, initialValue: 321.09, currentValue: 0 },
      { status: 'closed' },
      PredictMarketStatus.CLOSED,
    );

    expect(screen.getByText('Lost $321.09')).toBeOnTheScreen();
    expect(screen.queryByText('Cash out')).toBeNull();
  });

  it('floors the won value to cents when market is closed', () => {
    renderComponent(
      { initialValue: 100, currentValue: 101.019 },
      { status: 'closed' },
      PredictMarketStatus.CLOSED,
    );

    expect(screen.getByText('Won $101.01')).toBeOnTheScreen();
  });

  it('renders a sub-cent gain as lost when market is closed', () => {
    renderComponent(
      { initialValue: 100, currentValue: 100.004 },
      { status: 'closed' },
      PredictMarketStatus.CLOSED,
    );

    expect(screen.getByText('Lost $100')).toBeOnTheScreen();
  });

  it('calls onCashOut with position on cash out press', () => {
    renderComponent();

    fireEvent.press(screen.getByText('Cash out'));

    expect(mockOnCashOut).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'pos-1' }),
    );
  });

  describe('optimistic updates UI', () => {
    it('hides current value when position is optimistic and market is open', () => {
      renderComponent({ optimistic: true, currentValue: 500 });

      expect(screen.queryByText('$500')).toBeNull();
    });

    it('hides percent PnL when position is optimistic and market is open', () => {
      renderComponent({ optimistic: true });

      expect(screen.queryByText('5.25%')).toBeNull();
    });

    it('shows initial value and outcome when position is optimistic', () => {
      renderComponent({ optimistic: true, initialValue: 123.45 });

      expect(
        screen.getByText('$123.45 on Yes to win $10', { exact: false }),
      ).toBeOnTheScreen();
    });
  });

  it('disables cash out button when position is optimistic', () => {
    renderComponent({ optimistic: true });

    const cashOutButton = screen.getByTestId(
      PredictMarketDetailsSelectorsIDs.MARKET_DETAILS_CASH_OUT_BUTTON,
    );

    expect(cashOutButton).toBeDisabled();
  });
});
