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
  PerpsFlipPositionConfirmSheetSelectorsIDs,
  PerpsTradeSheetSelectorsIDs,
} from '../Perps.testIds';
import PerpsFlipPositionConfirmSheet from '../components/PerpsFlipPositionConfirmSheet';
import PerpsOrderView from '../Views/PerpsOrderView/PerpsOrderView';
import Engine from '../../../../core/Engine';

const MID_PRICE = 50000; // BTC mid in the Shape A harness fixtures
// Available to trade the order form reads from the harness active-asset stream.
const ACCOUNT_BALANCE = 10000;
/** CI shards compile large RN deps before these cases; keep headroom above the 30s suite default. */
const ORDER_FLOW_TEST_TIMEOUT_MS = 60_000;
const ORDER_FORM_READY_TIMEOUT_MS = 20_000;
const ORDER_SUBMITTED_TIMEOUT_MS = 15_000;

describe('Perps component flows — integration', () => {
  describe('placing an order from a rendered order screen', () => {
    it(
      'submits a long market order through the rendered PerpsOrderView',
      async () => {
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

          // The trade sheet swaps its placeholder for the form after the
          // placeholder's native layout event, which the test renderer never
          // emits, so fire it and let the mount frame run.
          await act(async () => {
            fireEvent(
              screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACEHOLDER),
              'layout',
            );
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
          });

          // Act — PerpsOrderView re-renders while fees/validation settle; always
          // re-query the button inside waitFor to avoid stale unmounted nodes.
          await waitFor(
            () => {
              expect(
                screen.getByTestId(
                  PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON,
                ),
              ).not.toBeDisabled();
            },
            { timeout: ORDER_FORM_READY_TIMEOUT_MS },
          );

          await act(async () => {
            fireEvent.press(
              screen.getByTestId(
                PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON,
              ),
            );
          });

          // Assert
          await waitFor(
            () => {
              expect(perps.mocks.exchangeClient.order).toHaveBeenCalledTimes(1);
            },
            { timeout: ORDER_SUBMITTED_TIMEOUT_MS },
          );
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
              title: expect.stringMatching(/submitted/i),
            }),
          );
          await waitFor(
            () => {
              expect(perps.mocks.showToast).toHaveBeenCalledWith(
                expect.objectContaining({
                  title: expect.stringMatching(/filled/i),
                }),
              );
            },
            { timeout: 5000 },
          );
        } finally {
          perps.teardown();
        }
      },
      ORDER_FLOW_TEST_TIMEOUT_MS,
    );
  });

  describe('placing the maximum order from a rendered order screen', () => {
    it(
      'sizes the max order so margin plus the real quoted fee fits the account balance',
      async () => {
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
            fireEvent(
              screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACEHOLDER),
              'layout',
            );
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
          });
          await waitFor(
            () => {
              expect(
                screen.getByTestId(
                  PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON,
                ),
              ).not.toBeDisabled();
            },
            { timeout: ORDER_FORM_READY_TIMEOUT_MS },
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
              screen.getByTestId(
                PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON,
              ),
            );
          });

          // Assert
          await waitFor(
            () => {
              expect(perps.mocks.exchangeClient.order).toHaveBeenCalledTimes(1);
            },
            { timeout: ORDER_SUBMITTED_TIMEOUT_MS },
          );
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
      },
      ORDER_FLOW_TEST_TIMEOUT_MS,
    );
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
            title: 'Order filled',
          }),
        );
      } finally {
        perps.teardown();
      }
    });
  });
});
