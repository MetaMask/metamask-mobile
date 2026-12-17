import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import configureMockStore from 'redux-mock-store';
import { darkTheme, lightTheme } from '@metamask/design-tokens';
import type { Position } from '@metamask/perps-controller';
import ThemeProvider from '../../../../../component-library/providers/ThemeProvider/ThemeProvider';
import { fireImpact, ImpactMoment } from '../../../../../util/haptics';
import { PositionDetailsSheetSelectorsIDs } from '../PositionDetailsSheet.testIds';
import PositionSheetFooter, {
  type PositionSheetFooterProps,
} from './PositionSheetFooter';

jest.mock('../../../../../util/haptics');

const mockStore = configureMockStore();

const buildProps = (
  overrides: Partial<PositionSheetFooterProps> = {},
): PositionSheetFooterProps => ({
  isPerp: false,
  isClosed: false,
  isOwnPost: false,
  canSell: false,
  onCopyTrade: jest.fn(),
  onPerpsOrder: jest.fn(),
  onSpotTrade: jest.fn(),
  ...overrides,
});

describe('PositionSheetFooter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('another trader’s open position', () => {
    it('omits Copy trade when the viewer is in the UK', () => {
      render(<PositionSheetFooter {...buildProps({ showCopyTrade: false })} />);

      expect(
        screen.queryByTestId(
          PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON,
        ),
      ).toBeNull();
      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.BUY_BUTTON),
      ).toBeNull();
    });

    it('offers Copy trade and no spot buttons', () => {
      render(<PositionSheetFooter {...buildProps()} />);

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.BUY_BUTTON),
      ).toBeNull();
    });

    it('calls onCopyTrade and plays a secondary haptic when Copy trade is pressed', () => {
      const onCopyTrade = jest.fn();
      render(<PositionSheetFooter {...buildProps({ onCopyTrade })} />);

      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON),
      );

      expect(onCopyTrade).toHaveBeenCalledTimes(1);
      expect(fireImpact).toHaveBeenCalledWith(ImpactMoment.SecondaryCTA);
    });
  });

  describe('viewer’s own open spot position', () => {
    it('offers Buy and no Copy trade', () => {
      render(<PositionSheetFooter {...buildProps({ isOwnPost: true })} />);

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.BUY_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON,
        ),
      ).toBeNull();
    });

    it('offers Sell beside Buy when the viewer holds the token', () => {
      render(
        <PositionSheetFooter
          {...buildProps({ isOwnPost: true, canSell: true })}
        />,
      );

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SELL_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.BUY_BUTTON),
      ).toBeOnTheScreen();
    });

    it('hides Sell when the viewer holds nothing', () => {
      render(
        <PositionSheetFooter
          {...buildProps({ isOwnPost: true, canSell: false })}
        />,
      );

      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.SELL_BUTTON),
      ).toBeNull();
    });

    it('calls onSpotTrade with buy and a primary haptic when Buy is pressed', () => {
      const onSpotTrade = jest.fn();
      render(
        <PositionSheetFooter
          {...buildProps({ isOwnPost: true, onSpotTrade })}
        />,
      );

      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.BUY_BUTTON),
      );

      expect(onSpotTrade).toHaveBeenCalledWith('buy');
      expect(fireImpact).toHaveBeenCalledWith(ImpactMoment.PrimaryCTA);
    });

    it('calls onSpotTrade with sell when Sell is pressed', () => {
      const onSpotTrade = jest.fn();
      render(
        <PositionSheetFooter
          {...buildProps({ isOwnPost: true, canSell: true, onSpotTrade })}
        />,
      );

      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SELL_BUTTON),
      );

      expect(onSpotTrade).toHaveBeenCalledWith('sell');
    });
  });

  describe('viewer’s own open perp', () => {
    it('offers Long and Short and no Copy trade', () => {
      render(
        <PositionSheetFooter
          {...buildProps({ isOwnPost: true, isPerp: true })}
        />,
      );

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.LONG_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHORT_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON,
        ),
      ).toBeNull();
    });

    it('calls onPerpsOrder with short when Short is pressed', () => {
      const onPerpsOrder = jest.fn();
      render(
        <PositionSheetFooter
          {...buildProps({ isOwnPost: true, isPerp: true, onPerpsOrder })}
        />,
      );

      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHORT_BUTTON),
      );

      expect(onPerpsOrder).toHaveBeenCalledWith('short');
    });
  });

  describe('closed positions', () => {
    it.each([true, false])(
      'offers Long and Short on a closed perp (own post: %s)',
      (isOwnPost) => {
        render(
          <PositionSheetFooter
            {...buildProps({ isClosed: true, isPerp: true, isOwnPost })}
          />,
        );

        expect(
          screen.getByTestId(PositionDetailsSheetSelectorsIDs.LONG_BUTTON),
        ).toBeOnTheScreen();
        expect(
          screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHORT_BUTTON),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(
            PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON,
          ),
        ).toBeNull();
      },
    );

    it('offers only Buy on a closed spot position the viewer does not hold', () => {
      render(<PositionSheetFooter {...buildProps({ isClosed: true })} />);

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.BUY_BUTTON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.SELL_BUTTON),
      ).toBeNull();
    });
  });

  describe('perp the viewer already holds', () => {
    const longHolding = { symbol: 'BTC', size: '0.5' } as Position;
    const shortHolding = { symbol: 'BTC', size: '-0.5' } as Position;

    it.each([
      ['another trader’s open perp', { isOwnPost: false, isClosed: false }],
      ['own open perp', { isOwnPost: true, isClosed: false }],
      ['closed perp', { isOwnPost: false, isClosed: true }],
    ])(
      'offers Modify and Close instead of Copy trade, Long, or Short on %s',
      (_label, overrides) => {
        render(
          <PositionSheetFooter
            {...buildProps({
              ...overrides,
              isPerp: true,
              heldPosition: longHolding,
            })}
          />,
        );

        expect(
          screen.getByTestId(PositionDetailsSheetSelectorsIDs.MODIFY_BUTTON),
        ).toBeOnTheScreen();
        expect(
          screen.getByTestId(
            PositionDetailsSheetSelectorsIDs.CLOSE_POSITION_BUTTON,
          ),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId(
            PositionDetailsSheetSelectorsIDs.COPY_TRADE_BUTTON,
          ),
        ).toBeNull();
        expect(
          screen.queryByTestId(PositionDetailsSheetSelectorsIDs.LONG_BUTTON),
        ).toBeNull();
        expect(
          screen.queryByTestId(PositionDetailsSheetSelectorsIDs.SHORT_BUTTON),
        ).toBeNull();
      },
    );

    it('offers Modify and Close even when Copy trade is not allowed', () => {
      render(
        <PositionSheetFooter
          {...buildProps({
            isPerp: true,
            showCopyTrade: false,
            heldPosition: longHolding,
          })}
        />,
      );

      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.MODIFY_BUTTON),
      ).toBeOnTheScreen();
    });

    it.each([
      [longHolding, 'Close long'],
      [shortHolding, 'Close short'],
    ])('labels Close by the viewer’s side (size %#)', (heldPosition, label) => {
      render(
        <PositionSheetFooter {...buildProps({ isPerp: true, heldPosition })} />,
      );

      expect(
        screen.getByTestId(
          PositionDetailsSheetSelectorsIDs.CLOSE_POSITION_BUTTON,
        ),
      ).toHaveTextContent(label);
    });

    it('calls onModifyPosition with the held position', () => {
      const onModifyPosition = jest.fn();
      render(
        <PositionSheetFooter
          {...buildProps({
            isPerp: true,
            heldPosition: longHolding,
            onModifyPosition,
          })}
        />,
      );

      fireEvent.press(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.MODIFY_BUTTON),
      );

      expect(onModifyPosition).toHaveBeenCalledWith(longHolding);
    });

    it('calls onClosePosition with the held position and a secondary haptic', () => {
      const onClosePosition = jest.fn();
      render(
        <PositionSheetFooter
          {...buildProps({
            isPerp: true,
            heldPosition: shortHolding,
            onClosePosition,
          })}
        />,
      );

      fireEvent.press(
        screen.getByTestId(
          PositionDetailsSheetSelectorsIDs.CLOSE_POSITION_BUTTON,
        ),
      );

      expect(onClosePosition).toHaveBeenCalledWith(shortHolding);
      expect(fireImpact).toHaveBeenCalledWith(ImpactMoment.SecondaryCTA);
    });

    it('ignores a held position on a spot footer', () => {
      render(
        <PositionSheetFooter
          {...buildProps({ isOwnPost: true, heldPosition: longHolding })}
        />,
      );

      expect(
        screen.queryByTestId(PositionDetailsSheetSelectorsIDs.MODIFY_BUTTON),
      ).toBeNull();
      expect(
        screen.getByTestId(PositionDetailsSheetSelectorsIDs.BUY_BUTTON),
      ).toBeOnTheScreen();
    });
  });

  describe('perp Long and Short fills', () => {
    const renderPerpFooter = (appTheme: 'light' | 'dark') => {
      const store = mockStore({ user: { appTheme } });

      return render(
        <Provider store={store}>
          <ThemeProvider>
            <PositionSheetFooter
              {...buildProps({ isOwnPost: true, isPerp: true })}
            />
          </ThemeProvider>
        </Provider>,
      );
    };

    it.each(['light', 'dark'] as const)(
      'fills Long and Short with the solid Perps palette in %s mode',
      (appTheme) => {
        renderPerpFooter(appTheme);
        const palette = appTheme === 'light' ? lightTheme : darkTheme;

        expect(
          screen.getByTestId(PositionDetailsSheetSelectorsIDs.LONG_BUTTON),
        ).toHaveStyle({ backgroundColor: palette.colors.success.default });
        expect(
          screen.getByTestId(PositionDetailsSheetSelectorsIDs.SHORT_BUTTON),
        ).toHaveStyle({ backgroundColor: palette.colors.error.default });
      },
    );
  });
});
