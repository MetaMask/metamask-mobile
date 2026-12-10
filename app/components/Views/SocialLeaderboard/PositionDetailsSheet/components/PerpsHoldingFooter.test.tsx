import React from 'react';
import { render, screen } from '@testing-library/react-native';
import type { Position } from '@metamask/perps-controller';
import { PositionDetailsSheetSelectorsIDs } from '../PositionDetailsSheet.testIds';
import PerpsHoldingFooter, {
  type PerpsHoldingFooterProps,
} from './PerpsHoldingFooter';

const mockUseHasExistingPosition = jest.fn();

jest.mock('../../../../UI/Perps/hooks/useHasExistingPosition', () => ({
  useHasExistingPosition: (params: unknown) =>
    mockUseHasExistingPosition(params),
}));

jest.mock('../../../../UI/Perps/providers/PerpsStreamManager', () => ({
  PerpsStreamProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

const holding = { symbol: 'xyz:TSLA', size: '-2' } as Position;

const buildProps = (
  overrides: Partial<PerpsHoldingFooterProps> = {},
): PerpsHoldingFooterProps => ({
  perpTradeSymbol: 'xyz:TSLA',
  isClosed: false,
  isOwnPost: false,
  canSell: false,
  onCopyTrade: jest.fn(),
  onPerpsOrder: jest.fn(),
  onSpotTrade: jest.fn(),
  onModifyPosition: jest.fn(),
  onClosePosition: jest.fn(),
  ...overrides,
});

describe('PerpsHoldingFooter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('looks up the viewer’s position for the sheet’s market', () => {
    mockUseHasExistingPosition.mockReturnValue({
      isLoading: false,
      existingPosition: null,
    });

    render(<PerpsHoldingFooter {...buildProps()} />);

    expect(mockUseHasExistingPosition).toHaveBeenCalledWith({
      asset: 'xyz:TSLA',
    });
  });

  it('renders no actions while the positions stream is loading', () => {
    mockUseHasExistingPosition.mockReturnValue({
      isLoading: true,
      existingPosition: null,
    });

    render(<PerpsHoldingFooter {...buildProps()} />);

    expect(
      screen.queryByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
    ).toBeNull();
    expect(
      screen.queryByTestId(PositionDetailsSheetSelectorsIDs.MODIFY_BUTTON),
    ).toBeNull();
  });

  it('offers Modify and Close short when the viewer holds a short', () => {
    mockUseHasExistingPosition.mockReturnValue({
      isLoading: false,
      existingPosition: holding,
    });

    render(<PerpsHoldingFooter {...buildProps()} />);

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.MODIFY_BUTTON),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(
        PositionDetailsSheetSelectorsIDs.CLOSE_POSITION_BUTTON,
      ),
    ).toHaveTextContent('Close short');
    expect(
      screen.queryByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
    ).toBeNull();
  });

  it('falls back to Copy trade once the position is gone', () => {
    mockUseHasExistingPosition.mockReturnValue({
      isLoading: false,
      existingPosition: holding,
    });
    const { rerender } = render(<PerpsHoldingFooter {...buildProps()} />);

    mockUseHasExistingPosition.mockReturnValue({
      isLoading: false,
      existingPosition: null,
    });
    rerender(<PerpsHoldingFooter {...buildProps()} />);

    expect(
      screen.queryByTestId(PositionDetailsSheetSelectorsIDs.MODIFY_BUTTON),
    ).toBeNull();
    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
    ).toBeOnTheScreen();
  });

  it('offers Long and Short on a closed perp the viewer does not hold', () => {
    mockUseHasExistingPosition.mockReturnValue({
      isLoading: false,
      existingPosition: null,
    });

    render(<PerpsHoldingFooter {...buildProps({ isClosed: true })} />);

    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.LONG_BUTTON),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHORT_BUTTON),
    ).toBeOnTheScreen();
  });
});
