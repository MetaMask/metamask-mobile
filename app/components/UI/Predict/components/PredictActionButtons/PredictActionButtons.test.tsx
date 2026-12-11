import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import PredictActionButtons from './PredictActionButtons';
import PredictBetButton from './PredictBetButton';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { TEST_HEX_COLORS } from '../../testUtils/mockColors';
import {
  PredictMarket,
  PredictOutcome,
  PredictMarketStatus,
  Recurrence,
  PriceUpdate,
} from '../../types';
import { useLiveMarketPrices } from '../../hooks/useLiveMarketPrices';

import { POLYMARKET_PROVIDER_ID } from '../../providers/polymarket/constants';
jest.mock('../../../../../../locales/i18n', () => ({
  locale: 'en',
  strings: jest.fn((key: string, params?: Record<string, string>) => {
    if (key === 'predict.claim_amount_text' && params?.amount) {
      return `Claim $${params.amount}`;
    }
    return key;
  }),
}));

jest.mock('../../hooks/useLiveMarketPrices');
const mockUseLiveMarketPrices = useLiveMarketPrices as jest.MockedFunction<
  typeof useLiveMarketPrices
>;

const createMockGetPrice =
  (priceMap: Map<string, PriceUpdate>) => (tokenId: string) =>
    priceMap.get(tokenId);

const createMockOutcome = (overrides = {}): PredictOutcome => ({
  id: 'outcome-1',
  providerId: POLYMARKET_PROVIDER_ID,
  marketId: 'market-1',
  title: 'Will it happen?',
  description: 'Test outcome',
  image: 'https://example.com/image.png',
  status: 'open',
  tokens: [
    { id: 'token-yes', title: 'Yes', price: 0.65 },
    { id: 'token-no', title: 'No', price: 0.35 },
  ],
  volume: 1000000,
  groupItemTitle: 'Test Group',
  ...overrides,
});

const createMockMarket = (overrides = {}): PredictMarket => ({
  id: 'market-1',
  providerId: POLYMARKET_PROVIDER_ID,
  slug: 'test-market',
  title: 'Test Market',
  description: 'Test market description',
  image: 'https://example.com/market.png',
  status: 'open',
  recurrence: Recurrence.NONE,
  category: 'sports',
  tags: ['test'],
  outcomes: [createMockOutcome()],
  liquidity: 500000,
  volume: 1000000,
  ...overrides,
});

const createMockGameMarket = (): PredictMarket =>
  createMockMarket({
    game: {
      id: 'game-1',
      startTime: '2024-12-15T13:00:00Z',
      status: 'ongoing',
      league: 'nfl',
      elapsed: '10:30',
      period: 'Q2',
      score: { away: 14, home: 7, raw: '14-7' },
      awayTeam: {
        id: 'sea',
        name: 'Seattle Seahawks',
        logo: 'https://example.com/sea.png',
        abbreviation: 'SEA',
        color: TEST_HEX_COLORS.TEAM_SEA,
        alias: 'Seahawks',
      },
      homeTeam: {
        id: 'den',
        name: 'Denver Broncos',
        logo: 'https://example.com/den.png',
        abbreviation: 'DEN',
        color: TEST_HEX_COLORS.TEAM_DEN,
        alias: 'Broncos',
      },
    },
  });

const createMockDrawCapableGameMarket = (): PredictMarket => {
  const homeOutcome = createMockOutcome({
    id: 'outcome-home',
    groupItemThreshold: 0,
    tokens: [{ id: 'token-home', title: 'Home', price: 0.42 }],
  });
  const drawOutcome = createMockOutcome({
    id: 'outcome-draw',
    groupItemThreshold: 1,
    tokens: [{ id: 'token-draw', title: 'Draw', price: 0.3 }],
  });
  const awayOutcome = createMockOutcome({
    id: 'outcome-away',
    groupItemThreshold: 2,
    tokens: [{ id: 'token-away', title: 'Away', price: 0.28 }],
  });

  return createMockMarket({
    outcomes: [awayOutcome, drawOutcome, homeOutcome],
    game: {
      id: 'game-ucl-1',
      startTime: '2024-12-15T13:00:00Z',
      status: 'ongoing',
      league: 'ucl',
      elapsed: '65:00',
      period: '2H',
      score: { away: 1, home: 2, raw: '1-2' },
      awayTeam: {
        id: 'psg',
        name: 'Paris Saint-Germain',
        logo: 'https://example.com/psg.png',
        abbreviation: 'PSG',
        color: TEST_HEX_COLORS.TEAM_SEA,
        alias: 'PSG',
      },
      homeTeam: {
        id: 'ars',
        name: 'Arsenal',
        logo: 'https://example.com/ars.png',
        abbreviation: 'ARS',
        color: TEST_HEX_COLORS.TEAM_DEN,
        alias: 'Arsenal',
      },
    },
  });
};

const createMockEsportsDrawMarket = (): PredictMarket => {
  const homeOutcome = createMockOutcome({
    id: 'outcome-home',
    sportsMarketType: 'moneyline',
    groupItemTitle: 'Nigma',
    negRisk: true,
    tokens: [{ id: 'token-home', title: 'Yes', price: 0.44 }],
  });
  const drawOutcome = createMockOutcome({
    id: 'outcome-draw',
    sportsMarketType: 'moneyline',
    groupItemTitle: 'Draw',
    negRisk: true,
    tokens: [{ id: 'token-draw', title: 'Yes', price: 0.22 }],
  });
  const awayOutcome = createMockOutcome({
    id: 'outcome-away',
    sportsMarketType: 'moneyline',
    groupItemTitle: '1win',
    negRisk: true,
    tokens: [{ id: 'token-away', title: 'Yes', price: 0.34 }],
  });

  return createMockMarket({
    outcomes: [awayOutcome, drawOutcome, homeOutcome],
    game: {
      id: 'game-dota2-1',
      startTime: '2024-12-15T13:00:00Z',
      status: 'ongoing',
      league: 'dota2',
      elapsed: null,
      period: '0/2',
      score: { away: 0, home: 0, raw: '000-000|0-0|Bo2' },
      awayTeam: {
        id: '1win',
        name: '1win',
        logo: 'https://example.com/1win.png',
        abbreviation: '1WIN',
        color: TEST_HEX_COLORS.TEAM_SEA,
      },
      homeTeam: {
        id: 'nigma',
        name: 'Nigma',
        logo: 'https://example.com/nigma.png',
        abbreviation: 'NIGMA',
        color: TEST_HEX_COLORS.TEAM_DEN,
      },
    },
  });
};

const createDefaultProps = (overrides = {}) => ({
  market: createMockMarket(),
  outcome: createMockOutcome(),
  onBetPress: jest.fn(),
  testID: 'action-buttons',
  ...overrides,
});

describe('PredictActionButtons', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseLiveMarketPrices.mockReturnValue({
      prices: new Map(),
      getPrice: () => undefined,
      isConnected: false,
      lastUpdateTime: null,
    });
  });

  describe('loading state', () => {
    it('renders skeleton when loading', () => {
      const props = createDefaultProps({ isLoading: true });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(
        screen.getByTestId('action-buttons-skeleton-button-1'),
      ).toBeOnTheScreen();
    });

    it('does not render buttons when loading', () => {
      const props = createDefaultProps({ isLoading: true });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.queryByText('YES')).not.toBeOnTheScreen();
    });
  });

  describe('claim button', () => {
    it('renders claim button when claimable amount is positive', () => {
      const mockOnClaimPress = jest.fn();
      const props = createDefaultProps({
        claimableAmount: 50.25,
        onClaimPress: mockOnClaimPress,
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('Claim $50.25')).toBeOnTheScreen();
    });

    it('calls onClaimPress when claim button is pressed', () => {
      const mockOnClaimPress = jest.fn();
      const props = createDefaultProps({
        claimableAmount: 50.25,
        onClaimPress: mockOnClaimPress,
      });

      renderWithProvider(<PredictActionButtons {...props} />);
      fireEvent.press(screen.getByTestId('action-buttons-claim'));

      expect(mockOnClaimPress).toHaveBeenCalledTimes(1);
    });

    it('does not render claim button when claimable amount is zero', () => {
      const props = createDefaultProps({
        claimableAmount: 0,
        onClaimPress: jest.fn(),
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.queryByText(/Claim/)).not.toBeOnTheScreen();
    });

    it('does not render claim button when onClaimPress is not provided', () => {
      const props = createDefaultProps({
        claimableAmount: 50.25,
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.queryByText(/Claim/)).not.toBeOnTheScreen();
    });

    it('renders claim button without amount for game markets', () => {
      const mockOnClaimPress = jest.fn();
      const props = createDefaultProps({
        market: createMockGameMarket(),
        claimableAmount: 50.25,
        onClaimPress: mockOnClaimPress,
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByTestId('action-buttons-claim')).toBeOnTheScreen();
      expect(screen.queryByText('Claim $50.25')).not.toBeOnTheScreen();
    });
  });

  describe('bet buttons for standard markets', () => {
    it('renders yes and no buttons for open market', () => {
      const props = createDefaultProps();

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('YES')).toBeOnTheScreen();
      expect(screen.getByText('NO')).toBeOnTheScreen();
      expect(screen.getAllByText('65¢')).toHaveLength(1);
      expect(screen.getAllByText('35¢')).toHaveLength(1);
    });

    it('calls onBetPress with yes token when yes button is pressed', () => {
      const mockOnBetPress = jest.fn();
      const outcome = createMockOutcome();
      const props = createDefaultProps({ onBetPress: mockOnBetPress, outcome });

      renderWithProvider(<PredictActionButtons {...props} />);
      fireEvent.press(screen.getByTestId('action-buttons-bet-yes'));

      expect(mockOnBetPress).toHaveBeenCalledWith(outcome.tokens[0]);
    });

    it('calls onBetPress with no token when no button is pressed', () => {
      const mockOnBetPress = jest.fn();
      const outcome = createMockOutcome();
      const props = createDefaultProps({ onBetPress: mockOnBetPress, outcome });

      renderWithProvider(<PredictActionButtons {...props} />);
      fireEvent.press(screen.getByTestId('action-buttons-bet-no'));

      expect(mockOnBetPress).toHaveBeenCalledWith(outcome.tokens[1]);
    });

    it('renders nothing for closed market', () => {
      const props = createDefaultProps({
        market: createMockMarket({ status: PredictMarketStatus.CLOSED }),
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.queryByText('YES')).not.toBeOnTheScreen();
      expect(screen.queryByText('NO')).not.toBeOnTheScreen();
    });

    it('passes carousel mode to bet buttons', () => {
      const props = createDefaultProps({ isCarousel: true });

      const { UNSAFE_getAllByType } = renderWithProvider(
        <PredictActionButtons {...props} />,
      );

      const betButtons = UNSAFE_getAllByType(PredictBetButton);

      expect(betButtons[0].props.size).toBe('md');
      expect(betButtons[1].props.size).toBe('md');
    });
  });

  describe('bet buttons for game markets', () => {
    it('renders team abbreviations as labels', () => {
      const props = createDefaultProps({
        market: createMockGameMarket(),
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('SEA')).toBeOnTheScreen();
      expect(screen.getByText('DEN')).toBeOnTheScreen();
      expect(screen.getAllByText('65¢')).toHaveLength(1);
      expect(screen.getAllByText('35¢')).toHaveLength(1);
    });

    it('uses token-matched teams when a game moneyline returns home-away tokens', () => {
      const outcome = createMockOutcome({
        sportsMarketType: 'moneyline',
        tokens: [
          {
            id: 'token-ivashka',
            title: 'Ilya Ivashka',
            shortTitle: 'IVASHKA',
            price: 0.63,
          },
          {
            id: 'token-stewart',
            title: 'Hamish Stewart',
            shortTitle: 'STEWART',
            price: 0.38,
          },
        ],
      });
      const market = createMockMarket({
        outcomes: [outcome],
        game: {
          id: 'game-atp-1',
          startTime: '2026-05-22T07:30:00Z',
          status: 'scheduled',
          league: 'atp',
          elapsed: null,
          period: null,
          score: null,
          awayTeam: {
            id: 'stewart',
            name: 'Hamish Stewart',
            logo: 'https://example.com/stewart.png',
            abbreviation: 'STEWART',
            color: TEST_HEX_COLORS.TEAM_SEA,
            alias: 'H. Stewart',
          },
          homeTeam: {
            id: 'ivashka',
            name: 'Ilya Ivashka',
            logo: 'https://example.com/ivashka.png',
            abbreviation: 'IVASHKA',
            color: TEST_HEX_COLORS.TEAM_DEN,
            alias: 'I. Ivashka',
          },
        },
      });

      const mockOnBetPress = jest.fn();
      const props = createDefaultProps({
        market,
        outcome,
        onBetPress: mockOnBetPress,
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('IVASHKA')).toBeOnTheScreen();
      expect(screen.getByText('STEWART')).toBeOnTheScreen();
      expect(screen.getAllByText('63¢')).toHaveLength(1);
      expect(screen.getAllByText('38¢')).toHaveLength(1);

      fireEvent.press(screen.getByTestId('action-buttons-bet-yes'));
      fireEvent.press(screen.getByTestId('action-buttons-bet-no'));

      expect(mockOnBetPress).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ id: 'token-ivashka' }),
      );
      expect(mockOnBetPress).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ id: 'token-stewart' }),
      );
    });

    it('calls onBetPress with correct token for away team', () => {
      const mockOnBetPress = jest.fn();
      const outcome = createMockOutcome();
      const props = createDefaultProps({
        market: createMockGameMarket(),
        outcome,
        onBetPress: mockOnBetPress,
      });

      renderWithProvider(<PredictActionButtons {...props} />);
      fireEvent.press(screen.getByTestId('action-buttons-bet-yes'));

      expect(mockOnBetPress).toHaveBeenCalledWith(outcome.tokens[0]);
    });

    it('calls onBetPress with correct token for home team', () => {
      const mockOnBetPress = jest.fn();
      const outcome = createMockOutcome();
      const props = createDefaultProps({
        market: createMockGameMarket(),
        outcome,
        onBetPress: mockOnBetPress,
      });

      renderWithProvider(<PredictActionButtons {...props} />);
      fireEvent.press(screen.getByTestId('action-buttons-bet-no'));

      expect(mockOnBetPress).toHaveBeenCalledWith(outcome.tokens[1]);
    });

    it('renders home, draw, and away buttons for draw-capable leagues', () => {
      const market = createMockDrawCapableGameMarket();
      const props = createDefaultProps({
        market,
        outcome: market.outcomes[0],
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('ARS')).toBeOnTheScreen();
      expect(screen.getByText('DRAW')).toBeOnTheScreen();
      expect(screen.getByText('PSG')).toBeOnTheScreen();
      expect(screen.getAllByText('42¢')).toHaveLength(1);
      expect(screen.getAllByText('30¢')).toHaveLength(1);
      expect(screen.getAllByText('28¢')).toHaveLength(1);
    });

    it('calls onBetPress with draw token for draw-capable leagues', () => {
      const market = createMockDrawCapableGameMarket();
      const mockOnBetPress = jest.fn();
      const props = createDefaultProps({
        market,
        outcome: market.outcomes[0],
        onBetPress: mockOnBetPress,
      });

      renderWithProvider(<PredictActionButtons {...props} />);
      fireEvent.press(screen.getByTestId('action-buttons-bet-draw'));

      expect(mockOnBetPress).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'token-draw' }),
      );
    });

    it('routes explicit esports draw buttons to distinct neg-risk tokens', () => {
      const market = createMockEsportsDrawMarket();
      const mockOnBetPress = jest.fn();
      const props = createDefaultProps({
        market,
        outcome: market.outcomes[0],
        onBetPress: mockOnBetPress,
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('NIGMA')).toBeOnTheScreen();
      expect(screen.getByText('DRAW')).toBeOnTheScreen();
      expect(screen.getByText('1WIN')).toBeOnTheScreen();

      fireEvent.press(screen.getByTestId('action-buttons-bet-yes'));
      fireEvent.press(screen.getByTestId('action-buttons-bet-draw'));
      fireEvent.press(screen.getByTestId('action-buttons-bet-no'));

      expect(mockOnBetPress).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ id: 'token-home' }),
      );
      expect(mockOnBetPress).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ id: 'token-draw' }),
      );
      expect(mockOnBetPress).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({ id: 'token-away' }),
      );
    });

    it('renders combined esports moneyline draw tokens', () => {
      const outcome = createMockOutcome({
        sportsMarketType: 'moneyline',
        tokens: [
          { id: 'token-home', title: 'Nigma', price: 0.44 },
          { id: 'token-draw', title: 'Draw', price: 0.22 },
          { id: 'token-away', title: '1win', price: 0.34 },
        ],
      });
      const market = createMockMarket({
        outcomes: [outcome],
        game: {
          ...(createMockEsportsDrawMarket().game as NonNullable<
            PredictMarket['game']
          >),
        },
      });
      const props = createDefaultProps({
        market,
        outcome,
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('NIGMA')).toBeOnTheScreen();
      expect(screen.getByText('DRAW')).toBeOnTheScreen();
      expect(screen.getByText('1WIN')).toBeOnTheScreen();
      expect(mockUseLiveMarketPrices).toHaveBeenCalledWith(
        ['token-home', 'token-draw', 'token-away'],
        { enabled: true },
      );
    });

    it('renders two-way esports moneylines without a draw button', () => {
      const market = createMockEsportsDrawMarket();
      const twoWayOutcome = createMockOutcome({
        sportsMarketType: 'moneyline',
        tokens: [
          { id: 'token-home', title: 'Nigma', price: 0.58 },
          { id: 'token-away', title: '1win', price: 0.42 },
        ],
      });
      const props = createDefaultProps({
        market: createMockMarket({
          ...market,
          outcomes: [twoWayOutcome],
        }),
        outcome: twoWayOutcome,
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('NIGMA')).toBeOnTheScreen();
      expect(screen.getByText('1WIN')).toBeOnTheScreen();
      expect(screen.queryByText('DRAW')).not.toBeOnTheScreen();
      expect(screen.queryByTestId('action-buttons-bet-draw')).toBeNull();
    });

    it('ignores extended non-moneyline outcomes for draw-capable leagues', () => {
      const market = createMockDrawCapableGameMarket();
      const [awayOutcome, drawOutcome, homeOutcome] = market.outcomes;
      const extendedMarket = {
        ...market,
        outcomes: [
          createMockOutcome({
            id: 'outcome-spread',
            sportsMarketType: 'spreads',
            groupItemThreshold: -2.5,
            tokens: [{ id: 'token-spread', title: 'Spread', price: 0.16 }],
          }),
          { ...awayOutcome, sportsMarketType: 'moneyline' },
          createMockOutcome({
            id: 'outcome-halftime',
            sportsMarketType: 'soccer_halftime_result',
            groupItemThreshold: 1,
            tokens: [{ id: 'token-halftime', title: 'Draw', price: 0.2 }],
          }),
          { ...drawOutcome, sportsMarketType: 'moneyline' },
          { ...homeOutcome, sportsMarketType: 'moneyline' },
        ],
      };

      const props = createDefaultProps({
        market: extendedMarket,
        outcome: extendedMarket.outcomes[0],
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('ARS')).toBeOnTheScreen();
      expect(screen.getByText('DRAW')).toBeOnTheScreen();
      expect(screen.getByText('PSG')).toBeOnTheScreen();
      expect(screen.getAllByText('42¢')).toHaveLength(1);
      expect(screen.getAllByText('30¢')).toHaveLength(1);
      expect(screen.getAllByText('28¢')).toHaveLength(1);
      expect(mockUseLiveMarketPrices).toHaveBeenCalledWith(
        ['token-home', 'token-draw', 'token-away'],
        { enabled: true },
      );
    });
  });

  describe('priority order', () => {
    it('shows loading skeleton over claim button', () => {
      const props = createDefaultProps({
        isLoading: true,
        claimableAmount: 50.25,
        onClaimPress: jest.fn(),
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(
        screen.getByTestId('action-buttons-skeleton-button-1'),
      ).toBeOnTheScreen();
      expect(screen.queryByText(/Claim/)).not.toBeOnTheScreen();
    });

    it('shows claim button over bet buttons', () => {
      const props = createDefaultProps({
        claimableAmount: 50.25,
        onClaimPress: jest.fn(),
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('Claim $50.25')).toBeOnTheScreen();
      expect(screen.queryByText('YES')).not.toBeOnTheScreen();
    });
  });

  describe('edge cases', () => {
    it('uses default testID when testID is not provided', () => {
      const props = createDefaultProps();
      delete (props as Partial<typeof props>).testID;

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(
        screen.getByTestId('predict-action-buttons-bet-yes'),
      ).toBeOnTheScreen();
    });

    it('renders nothing when outcome has less than 2 tokens', () => {
      const outcomeWithOneToken = createMockOutcome({
        tokens: [{ id: 'token-1', title: 'Yes', price: 0.65 }],
      });
      const props = createDefaultProps({ outcome: outcomeWithOneToken });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(
        screen.queryByTestId('action-buttons-bet-yes'),
      ).not.toBeOnTheScreen();
    });

    it('rounds prices to whole numbers', () => {
      const outcomeWithDecimalPrices = createMockOutcome({
        tokens: [
          { id: 'token-yes', title: 'Yes', price: 0.654 },
          { id: 'token-no', title: 'No', price: 0.346 },
        ],
      });
      const props = createDefaultProps({ outcome: outcomeWithDecimalPrices });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('YES')).toBeOnTheScreen();
      expect(screen.getByText('NO')).toBeOnTheScreen();
      expect(screen.getAllByText('65¢')).toHaveLength(1);
      expect(screen.getAllByText('35¢')).toHaveLength(1);
    });
  });

  describe('live price updates', () => {
    it('displays live prices when available', () => {
      const priceMap = new Map<string, PriceUpdate>([
        [
          'token-yes',
          { tokenId: 'token-yes', price: 0.72, bestBid: 0.71, bestAsk: 0.73 },
        ],
        [
          'token-no',
          { tokenId: 'token-no', price: 0.28, bestBid: 0.27, bestAsk: 0.29 },
        ],
      ]);
      mockUseLiveMarketPrices.mockReturnValue({
        prices: priceMap,
        getPrice: createMockGetPrice(priceMap),
        isConnected: true,
        lastUpdateTime: Date.now(),
      });
      const props = createDefaultProps();

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('YES')).toBeOnTheScreen();
      expect(screen.getByText('NO')).toBeOnTheScreen();
      expect(screen.getAllByText('73¢')).toHaveLength(1);
      expect(screen.getAllByText('29¢')).toHaveLength(1);
    });

    it('falls back to static prices when live prices unavailable', () => {
      mockUseLiveMarketPrices.mockReturnValue({
        prices: new Map(),
        getPrice: () => undefined,
        isConnected: false,
        lastUpdateTime: null,
      });
      const props = createDefaultProps();

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('YES')).toBeOnTheScreen();
      expect(screen.getByText('NO')).toBeOnTheScreen();
      expect(screen.getAllByText('65¢')).toHaveLength(1);
      expect(screen.getAllByText('35¢')).toHaveLength(1);
    });

    it('uses partial live prices with fallback for missing tokens', () => {
      const priceMap = new Map<string, PriceUpdate>([
        [
          'token-yes',
          { tokenId: 'token-yes', price: 0.8, bestBid: 0.79, bestAsk: 0.81 },
        ],
      ]);
      mockUseLiveMarketPrices.mockReturnValue({
        prices: priceMap,
        getPrice: createMockGetPrice(priceMap),
        isConnected: true,
        lastUpdateTime: Date.now(),
      });
      const props = createDefaultProps();

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('YES')).toBeOnTheScreen();
      expect(screen.getByText('NO')).toBeOnTheScreen();
      expect(screen.getAllByText('81¢')).toHaveLength(1);
      expect(screen.getAllByText('35¢')).toHaveLength(1);
    });

    it('subscribes with correct token IDs', () => {
      const props = createDefaultProps();

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(mockUseLiveMarketPrices).toHaveBeenCalledWith(
        ['token-yes', 'token-no'],
        { enabled: true },
      );
    });

    it('disables subscription when market is closed', () => {
      const props = createDefaultProps({
        market: createMockMarket({ status: PredictMarketStatus.CLOSED }),
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(mockUseLiveMarketPrices).toHaveBeenCalledWith(
        ['token-yes', 'token-no'],
        { enabled: false },
      );
    });

    it('disables subscription when loading', () => {
      const props = createDefaultProps({ isLoading: true });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(mockUseLiveMarketPrices).toHaveBeenCalledWith(
        ['token-yes', 'token-no'],
        { enabled: false },
      );
    });

    it('subscribes with sorted token IDs for draw-capable leagues', () => {
      const market = createMockDrawCapableGameMarket();
      const props = createDefaultProps({
        market,
        outcome: market.outcomes[0],
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(mockUseLiveMarketPrices).toHaveBeenCalledWith(
        ['token-home', 'token-draw', 'token-away'],
        { enabled: true },
      );
    });

    it('displays live prices for game markets', () => {
      const priceMap = new Map<string, PriceUpdate>([
        [
          'token-yes',
          { tokenId: 'token-yes', price: 0.55, bestBid: 0.54, bestAsk: 0.56 },
        ],
        [
          'token-no',
          { tokenId: 'token-no', price: 0.45, bestBid: 0.44, bestAsk: 0.46 },
        ],
      ]);
      mockUseLiveMarketPrices.mockReturnValue({
        prices: priceMap,
        getPrice: createMockGetPrice(priceMap),
        isConnected: true,
        lastUpdateTime: Date.now(),
      });
      const props = createDefaultProps({
        market: createMockGameMarket(),
      });

      renderWithProvider(<PredictActionButtons {...props} />);

      expect(screen.getByText('SEA')).toBeOnTheScreen();
      expect(screen.getByText('DEN')).toBeOnTheScreen();
      expect(screen.getAllByText('56¢')).toHaveLength(1);
      expect(screen.getAllByText('46¢')).toHaveLength(1);
    });
  });
});
