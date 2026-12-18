import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { screen, fireEvent } from '@testing-library/react-native';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import TopTraderCard from './TopTraderCard';
import type { TopTrader } from '../types';

const baseTrader: TopTrader = {
  id: 'trader-1',
  address: '0x0000000000000000000000000000000000000001',
  rank: 1,
  overallRank: 1,
  username: 'alpha.eth',
  avatarUri: 'https://example.com/avatar.png',
  percentageChange: 43,
  pnlValue: 963146.8,
  winRatePercent: 92,
  pnlPerChain: { base: 963146.8 },
  followerCount: 48707,
  isFollowing: false,
  isFollowReady: true,
};

const mockOnFollowPress = jest.fn();
const mockOnTraderPress = jest.fn();

describe('TopTraderCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders username and PnL', () => {
    renderWithProvider(
      <TopTraderCard trader={baseTrader} onFollowPress={mockOnFollowPress} />,
    );
    expect(screen.getByText('alpha.eth')).toBeOnTheScreen();
    expect(screen.getByText('+$963.1K')).toBeOnTheScreen();
  });

  it('does not display ROI percentage on the card', () => {
    renderWithProvider(
      <TopTraderCard trader={baseTrader} onFollowPress={mockOnFollowPress} />,
    );
    expect(screen.queryByText('+43.0%')).not.toBeOnTheScreen();
  });

  it('renders with default testID when none is provided', () => {
    renderWithProvider(
      <TopTraderCard trader={baseTrader} onFollowPress={mockOnFollowPress} />,
    );
    expect(screen.getByTestId('top-trader-card-trader-1')).toBeOnTheScreen();
  });

  it('uses custom testID when provided', () => {
    renderWithProvider(
      <TopTraderCard
        trader={baseTrader}
        onFollowPress={mockOnFollowPress}
        testID="custom-test-id"
      />,
    );
    expect(screen.getByTestId('custom-test-id')).toBeOnTheScreen();
  });

  it('renders avatar image when avatarUri is present', () => {
    renderWithProvider(
      <TopTraderCard trader={baseTrader} onFollowPress={mockOnFollowPress} />,
    );
    expect(screen.getByTestId('top-trader-avatar-trader-1')).toBeOnTheScreen();
  });

  it('renders Maskicon fallback when avatarUri is absent', () => {
    const traderNoAvatar = { ...baseTrader, avatarUri: undefined };
    renderWithProvider(
      <TopTraderCard
        trader={traderNoAvatar}
        onFollowPress={mockOnFollowPress}
      />,
    );
    expect(
      screen.getByTestId(`top-trader-card-${traderNoAvatar.id}`),
    ).toBeOnTheScreen();
    expect(screen.queryByText('S')).toBeNull();
  });

  it('shows Follow when not following', () => {
    renderWithProvider(
      <TopTraderCard trader={baseTrader} onFollowPress={mockOnFollowPress} />,
    );
    expect(screen.getByText('Follow')).toBeOnTheScreen();
  });

  it('shows Following when isFollowing is true', () => {
    const followingTrader = { ...baseTrader, isFollowing: true };
    renderWithProvider(
      <TopTraderCard
        trader={followingTrader}
        onFollowPress={mockOnFollowPress}
      />,
    );
    expect(screen.getByText('Following')).toBeOnTheScreen();
  });

  it('calls onFollowPress with trader.id when Follow button is tapped', () => {
    renderWithProvider(
      <TopTraderCard trader={baseTrader} onFollowPress={mockOnFollowPress} />,
    );

    fireEvent.press(screen.getByText('Follow'));

    expect(mockOnFollowPress).toHaveBeenCalledWith('trader-1');
  });

  it('calls onTraderPress with trader id, username, and rank when card content is tapped', () => {
    renderWithProvider(
      <TopTraderCard
        trader={baseTrader}
        onFollowPress={mockOnFollowPress}
        onTraderPress={mockOnTraderPress}
      />,
    );

    fireEvent.press(screen.getByTestId('top-trader-card-trader-1'));

    expect(mockOnTraderPress).toHaveBeenCalledWith('trader-1', 'alpha.eth', 1);
  });

  it('calls onTraderPress when the card pressable area is tapped', () => {
    renderWithProvider(
      <TopTraderCard
        trader={baseTrader}
        onFollowPress={mockOnFollowPress}
        onTraderPress={mockOnTraderPress}
      />,
    );

    fireEvent.press(screen.getByText('+$963.1K'));

    expect(mockOnTraderPress).toHaveBeenCalledWith('trader-1', 'alpha.eth', 1);
  });

  it('forwards trader.overallRank (not the filtered rank) to onTraderPress so the profile podium gates on true top-3 traders', () => {
    const filteredTrader: TopTrader = {
      ...baseTrader,
      rank: 1,
      overallRank: 50,
    };
    renderWithProvider(
      <TopTraderCard
        trader={filteredTrader}
        onFollowPress={mockOnFollowPress}
        onTraderPress={mockOnTraderPress}
      />,
    );

    fireEvent.press(screen.getByTestId('top-trader-card-trader-1'));

    expect(mockOnTraderPress).toHaveBeenCalledWith('trader-1', 'alpha.eth', 50);
  });

  it('does not call onTraderPress when the prop is not provided', () => {
    renderWithProvider(
      <TopTraderCard trader={baseTrader} onFollowPress={mockOnFollowPress} />,
    );

    fireEvent.press(screen.getByTestId('top-trader-card-trader-1'));

    expect(mockOnTraderPress).not.toHaveBeenCalled();
  });

  it('Follow button fires onFollowPress independently of onTraderPress', () => {
    renderWithProvider(
      <TopTraderCard
        trader={baseTrader}
        onFollowPress={mockOnFollowPress}
        onTraderPress={mockOnTraderPress}
      />,
    );

    fireEvent.press(screen.getByText('Follow'));

    expect(mockOnFollowPress).toHaveBeenCalledWith('trader-1');
    expect(mockOnTraderPress).not.toHaveBeenCalled();
  });

  // The whole card is a single Pressable whose `style` render-prop swaps the
  // background between pressed / not-pressed. getByTestId returns the resolved
  // host View, so climb to the Pressable that owns the style *function* and
  // invoke it for each state to compare the resolved backgroundColor.
  const cardBackgroundColor = (pressed: boolean) => {
    let node = screen.getByTestId('top-trader-card-trader-1') as {
      props: { style?: unknown };
      parent: unknown;
    } | null;
    while (node && typeof node.props?.style !== 'function') {
      node = node.parent as typeof node;
    }
    const styleFn = node?.props.style as (state: {
      pressed: boolean;
    }) => StyleProp<ViewStyle>;
    return StyleSheet.flatten(styleFn({ pressed })).backgroundColor;
  };

  it('applies a pressed background to the whole card when pressed', () => {
    renderWithProvider(
      <TopTraderCard
        trader={baseTrader}
        onFollowPress={mockOnFollowPress}
        onTraderPress={mockOnTraderPress}
      />,
    );

    expect(cardBackgroundColor(true)).not.toBe(cardBackgroundColor(false));
  });

  it('does not apply the pressed background when the card is not interactive', () => {
    renderWithProvider(
      <TopTraderCard trader={baseTrader} onFollowPress={mockOnFollowPress} />,
    );

    expect(cardBackgroundColor(true)).toBe(cardBackgroundColor(false));
  });

  it('displays negative PnL values with correct sign', () => {
    const negativeTrader: TopTrader = {
      ...baseTrader,
      percentageChange: -15.3,
      pnlValue: -500,
    };
    renderWithProvider(
      <TopTraderCard
        trader={negativeTrader}
        onFollowPress={mockOnFollowPress}
      />,
    );
    expect(screen.getByText('-$500.00')).toBeOnTheScreen();
  });
});
