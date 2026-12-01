/**
 * Integration tests — perps rendered-component flows, Shape C.
 *
 * These render real perps UI and drive it with user presses. The component
 * hooks reach the Shape B Engine shim, which delegates into the real
 * TradingService and real HyperLiquidProvider while the SDK/native I/O
 * boundary stays mocked by the harness.
 */

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { type Position } from '@metamask/perps-controller';
import React from 'react';

import { buildPerpsComponentHarness } from '../../../../../tests/integration/harnesses/perps/perps-component';
import {
  PerpsAmountDisplaySelectorsIDs,
  PerpsFlipPositionConfirmSheetSelectorsIDs,
  PerpsLimitPriceBottomSheetSelectorsIDs,
  PerpsOrderHeaderSelectorsIDs,
  PerpsOrderTypeBottomSheetSelectorsIDs,
  PerpsOrderViewSelectorsIDs,
} from '../Perps.testIds';
import { KeypadTestIds } from '../../../Base/Keypad/Keypad.testIds';
import PerpsFlipPositionConfirmSheet from '../components/PerpsFlipPositionConfirmSheet';
import PerpsOrderView from '../Views/PerpsOrderView/PerpsOrderView';
import Engine from '../../../../core/Engine';

const MID_PRICE = 50000; // BTC mid in the Shape A harness fixtures
// Available to trade the order form reads from the harness active-asset stream.
const ACCOUNT_BALANCE = 10000;

describe('Perps component flows — integration', () => {
  describe('placing an order from a rendered order screen', () => {
    it('submits a long market order through the rendered PerpsOrderView', async () => {
      // Arrange
      const perps = buildPerpsComponentHarness();
      try {
        perps.harness.setupTradingReady();
        perps.renderScreenWithFlow(PerpsOrderView, {
          routeName: 'PerpsOrder',
          initialParams: {
            asset: 'BTC',
            direction: 'long',
            amount: '100',
            leverage: 3,
            defaultSzDecimals: 3,
            defaultMaxLeverage: 50,
          },
        });

        // Act — PerpsOrderView re-renders while fees/validation settle; always
        // re-query the button inside waitFor to avoid stale unmounted nodes.
        await act(async () => {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        });
        await waitFor(
          () => {
            expect(
              screen.getByTestId(PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON),
            ).not.toBeDisabled();
          },
          { timeout: 10000 },
        );

        await act(async () => {
          fireEvent.press(
            screen.getByTestId(PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON),
          );
        });

        // Assert
        await waitFor(() => {
          expect(perps.mocks.exchangeClient.order).toHaveBeenCalledTimes(1);
        });
        expect(perps.mocks.exchangeClient.order).toHaveBeenCalledWith(
          expect.objectContaining({
            orders: [
              expect.objectContaining({
                a: 0,
                b: true,
                t: { limit: { tif: 'FrontendMarket' } },
              }),
            ],
          }),
        );
        expect(perps.mocks.showToast).toHaveBeenCalledWith(
          expect.objectContaining({
            labelOptions: expect.arrayContaining([
              expect.objectContaining({
                label: expect.stringMatching(/submitted/i),
              }),
            ]),
          }),
        );
        await waitFor(
          () => {
            expect(perps.mocks.showToast).toHaveBeenCalledWith(
              expect.objectContaining({
                labelOptions: expect.arrayContaining([
                  expect.objectContaining({
                    label: expect.stringMatching(/filled/i),
                  }),
                ]),
              }),
            );
          },
          { timeout: 2000 },
        );
      } finally {
        perps.teardown();
      }
    });
  });

  describe('placing a sub-$1 limit order from a rendered order screen', () => {
    // ENA trades near $0.10 with szDecimals 0, so HyperLiquid allows 6 price
    // decimals. A size-decimals fallback of 6 would leave 0 and round the
    // price to zero.
    const ENA_MID = '0.0988';
    const ENA_ASSET_ID = 2;
    const enaUniverse = [
      { name: 'BTC', szDecimals: 3, maxLeverage: 50 },
      { name: 'ETH', szDecimals: 4, maxLeverage: 50 },
      { name: 'ENA', szDecimals: 0, maxLeverage: 10 },
    ];
    const enaAssetContext = {
      funding: '0.0001',
      openInterest: '1000',
      prevDayPx: '0.0980',
      dayNtlVlm: '1000000',
      markPx: ENA_MID,
      midPx: ENA_MID,
      oraclePx: ENA_MID,
    };
    const keypadKeys: Record<string, string> = {
      '0': KeypadTestIds.KEY_0,
      '1': KeypadTestIds.KEY_1,
      '5': KeypadTestIds.KEY_5,
      '8': KeypadTestIds.KEY_8,
      '9': KeypadTestIds.KEY_9,
      '2': KeypadTestIds.KEY_2,
      '.': KeypadTestIds.KEY_DOT,
    };

    it.each([
      { direction: 'long', limitPrice: '0.0985', isBuy: true },
      { direction: 'short', limitPrice: '0.0992', isBuy: false },
    ] as const)(
      'enables the $direction ENA button and submits the $limitPrice limit price to the venue',
      async ({ direction, limitPrice, isBuy }) => {
        // Arrange
        const perps = buildPerpsComponentHarness({
          assetMapping: [
            ['BTC', 0],
            ['ETH', 1],
            ['ENA', ENA_ASSET_ID],
          ],
          cachedPrices: { ENA: ENA_MID },
        });
        const restoreParamValidation =
          perps.harness.useRealOrderParamValidation();
        const providerValidation = jest.spyOn(
          perps.harness.provider,
          'validateOrder',
        );
        try {
          perps.harness.setupTradingReady();
          const { infoClient } = perps.mocks;
          infoClient.meta.mockResolvedValue({ universe: enaUniverse });
          infoClient.metaAndAssetCtxs.mockResolvedValue([
            { universe: enaUniverse },
            [
              { ...enaAssetContext, markPx: '50000', midPx: '50000' },
              { ...enaAssetContext, markPx: '3000', midPx: '3000' },
              enaAssetContext,
            ],
          ]);
          infoClient.allMids.mockResolvedValue({
            BTC: '50000',
            ETH: '3000',
            ENA: ENA_MID,
          });
          perps.renderScreenWithFlow(PerpsOrderView, {
            routeName: 'PerpsOrder',
            initialParams: {
              asset: 'ENA',
              direction,
              leverage: 5,
              defaultSzDecimals: 0,
              defaultMaxLeverage: 10,
            },
            streamOverrides: {
              prices: {
                ENA: {
                  price: ENA_MID,
                  markPrice: ENA_MID,
                  percentChange24h: '1',
                },
              },
              topOfBook: { bestBid: '0.0987', bestAsk: '0.0989' },
            },
          });

          // Act — type a $100 amount, then switch to a limit order and type
          // the limit price.
          fireEvent.press(
            await screen.findByTestId(PerpsAmountDisplaySelectorsIDs.TOUCHABLE),
          );
          for (const key of '100') {
            fireEvent.press(await screen.findByTestId(keypadKeys[key]));
          }
          fireEvent.press(
            await screen.findByTestId(PerpsOrderViewSelectorsIDs.KEYPAD_DONE),
          );
          fireEvent.press(
            await screen.findByTestId(
              PerpsOrderHeaderSelectorsIDs.ORDER_TYPE_BUTTON,
            ),
          );
          fireEvent.press(
            await screen.findByTestId(
              PerpsOrderTypeBottomSheetSelectorsIDs.LIMIT_OPTION,
            ),
          );
          for (const key of limitPrice) {
            fireEvent.press(await screen.findByTestId(keypadKeys[key]));
          }
          fireEvent.press(
            await screen.findByTestId(
              PerpsLimitPriceBottomSheetSelectorsIDs.CONFIRM_BUTTON,
            ),
          );
          await screen.findByTestId(PerpsOrderViewSelectorsIDs.LIMIT_PRICE_ROW);

          // Assert — the real validation hook and provider accept the order.
          await waitFor(
            () => {
              expect(
                screen.getByTestId(
                  PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON,
                ),
              ).not.toBeDisabled();
            },
            { timeout: 10000 },
          );
          await act(async () => {
            fireEvent.press(
              screen.getByTestId(PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON),
            );
          });
          await waitFor(() => {
            expect(perps.mocks.exchangeClient.order).toHaveBeenCalledTimes(1);
          });
          expect(providerValidation).toHaveBeenCalledWith(
            expect.objectContaining({
              symbol: 'ENA',
              orderType: 'limit',
              price: limitPrice,
            }),
          );
          const validationResults = await Promise.all(
            providerValidation.mock.results.map(({ value }) => value),
          );
          expect(validationResults).not.toContainEqual(
            expect.objectContaining({ isValid: false }),
          );
          expect(perps.mocks.exchangeClient.order).toHaveBeenCalledWith(
            expect.objectContaining({
              orders: [
                expect.objectContaining({
                  a: ENA_ASSET_ID,
                  b: isBuy,
                  p: limitPrice,
                  t: { limit: { tif: 'Gtc' } },
                }),
              ],
            }),
          );
        } finally {
          restoreParamValidation();
          perps.teardown();
        }
      },
    );
  });

  describe('placing the maximum order from a rendered order screen', () => {
    it('sizes the max order so margin plus the real quoted fee fits the account balance', async () => {
      // Arrange — 20x makes the fee a large share of margin, beyond the flat
      // margin buffer, so the order only fits when the fee is reserved.
      const leverage = 20;
      const perps = buildPerpsComponentHarness();
      try {
        perps.harness.setupTradingReady();
        perps.renderScreenWithFlow(PerpsOrderView, {
          routeName: 'PerpsOrder',
          initialParams: {
            asset: 'BTC',
            direction: 'long',
            amount: '100000000',
            leverage,
            defaultSzDecimals: 3,
            defaultMaxLeverage: 50,
          },
        });
        await act(async () => {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        });
        await waitFor(
          () => {
            expect(
              screen.getByTestId(PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON),
            ).not.toBeDisabled();
          },
          { timeout: 10000 },
        );
        const { protocolFeeRate = 0, metamaskFeeRate = 0 } =
          await Engine.context.PerpsController.calculateFees({
            orderType: 'market',
            isMaker: false,
            symbol: 'BTC',
          });
        const feeRate = protocolFeeRate + metamaskFeeRate;

        // Act
        await act(async () => {
          fireEvent.press(
            screen.getByTestId(PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON),
          );
        });

        // Assert
        await waitFor(() => {
          expect(perps.mocks.exchangeClient.order).toHaveBeenCalledTimes(1);
        });
        const [{ orders }] = perps.mocks.exchangeClient.order.mock.calls[0];
        const notional = Number.parseFloat(orders[0].s) * MID_PRICE;
        expect(feeRate).toBeGreaterThan(0);
        expect(notional / leverage + notional * feeRate).toBeLessThanOrEqual(
          ACCOUNT_BALANCE,
        );
        expect(notional).toBeGreaterThan(
          (ACCOUNT_BALANCE / (1 / leverage + feeRate)) * 0.97,
        );
      } finally {
        perps.teardown();
      }
    });
  });

  describe('reversing a position from a rendered confirmation sheet', () => {
    it('submits the flip market order from a rendered button press', async () => {
      // Arrange
      const perps = buildPerpsComponentHarness();
      try {
        perps.harness.setupTradingReady();
        const openLongBTC: Position = {
          symbol: 'BTC',
          size: '0.1',
          entryPrice: '50000',
          positionValue: '5000',
          unrealizedPnl: '0',
          marginUsed: '500',
          leverage: { type: 'cross' as const, value: 10 },
          liquidationPrice: '45000',
          maxLeverage: 50,
          returnOnEquity: '0',
          cumulativeFunding: { allTime: '0', sinceOpen: '0', sinceChange: '0' },
          takeProfitCount: 0,
          stopLossCount: 0,
        };
        perps.renderWithFlow(
          <PerpsFlipPositionConfirmSheet position={openLongBTC} />,
        );

        // Act
        await act(async () => {
          fireEvent.press(
            await screen.findByTestId(
              PerpsFlipPositionConfirmSheetSelectorsIDs.FLIP_BUTTON,
            ),
          );
        });

        // Assert
        await waitFor(() => {
          expect(perps.mocks.exchangeClient.order).toHaveBeenCalledTimes(1);
        });
        expect(perps.mocks.exchangeClient.order).toHaveBeenCalledWith(
          expect.objectContaining({
            orders: [
              expect.objectContaining({
                a: 0,
                b: false,
                t: { limit: { tif: 'FrontendMarket' } },
              }),
            ],
          }),
        );
        expect(perps.mocks.showToast).toHaveBeenCalledWith(
          expect.objectContaining({
            labelOptions: expect.arrayContaining([
              expect.objectContaining({
                label: 'Order filled',
              }),
            ]),
          }),
        );
      } finally {
        perps.teardown();
      }
    });
  });
});
