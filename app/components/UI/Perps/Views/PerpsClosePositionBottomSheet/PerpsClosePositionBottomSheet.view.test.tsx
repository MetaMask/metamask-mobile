/**
 * Component view tests for the close-position bottom sheet: app-language
 * formatting of the size and limit price draft, and the market close slippage.
 */
import '../../../../../../tests/component-view/mocks';

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { FeatureFlags } from '@metamask/remote-feature-flag-controller';
import Routes from '../../../../../constants/navigation/Routes';
import Engine from '../../../../../core/Engine';
import I18n, { strings } from '../../../../../../locales/i18n';
import { KeypadTestIds } from '../../../../Base/Keypad/Keypad.testIds';
import {
  createEthMarketForViews,
  createFundedAccountForViews,
  createLongPositionForViews,
} from '../../../../../../tests/component-view/fixtures/perpsViewFixtures';
import { renderPerpsView } from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import type { DeepPartial } from '../../../../../util/test/renderWithProvider';
import type { RootState } from '../../../../../reducers';
import { resetLastCloseOrderType } from '../../hooks/usePerpsClosePositionForm';
import {
  PerpsAmountDisplaySelectorsIDs,
  PerpsClosePositionBottomSheetSelectorsIDs,
} from '../../Perps.testIds';
import PerpsClosePositionBottomSheet from './PerpsClosePositionBottomSheet';

const renderCloseSheet = (
  options: {
    position?: ReturnType<typeof createLongPositionForViews>;
    limitOrderFlag?: boolean;
    perpsControllerState?: Record<string, unknown>;
  } = {},
) => {
  const position = options.position ?? createLongPositionForViews();
  const remoteFeatureFlags: FeatureFlags = options.limitOrderFlag
    ? {
        perpsClosePositionLimitOrderEnabled: {
          enabled: true,
          minimumVersion: '0.0.0',
        },
      }
    : {};
  const overrides: DeepPartial<RootState> = {
    engine: {
      backgroundState: {
        RemoteFeatureFlagController: { remoteFeatureFlags },
        ...(options.perpsControllerState
          ? { PerpsController: options.perpsControllerState }
          : {}),
      },
    },
  };

  const result = renderPerpsView(
    PerpsClosePositionBottomSheet,
    Routes.PERPS.CLOSE_POSITION,
    {
      overrides,
      initialParams: { position },
      streamOverrides: {
        account: createFundedAccountForViews('10000'),
        positions: [position],
        marketData: [createEthMarketForViews()],
      },
    },
  );

  act(() => {
    result.stream.emitPrices({
      ETH: {
        symbol: 'ETH',
        price: '2500',
        timestamp: Date.now(),
        isTradable: true,
      },
    });
  });

  return result;
};

describe('PerpsClosePositionBottomSheet', () => {
  const originalLocale = I18n.locale;

  beforeEach(() => {
    (Engine.context.PerpsController.closePosition as jest.Mock).mockClear();
    // The sheet remembers the last order type across mounts.
    resetLastCloseOrderType();
    (Engine.context.PerpsController.calculateFees as jest.Mock)
      .mockReset()
      .mockResolvedValue({
        feeRate: 0.00145,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.001,
      });
  });

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it('shows a fractional close size once in German, not re-parsed to zero', async () => {
    I18n.locale = 'de';
    renderCloseSheet({ position: createLongPositionForViews({ size: '0.5' }) });

    // Fiat primary: the token amount is the secondary line.
    expect(await screen.findByText('0,5 ETH')).toBeOnTheScreen();

    fireEvent.press(
      screen.getByTestId(
        PerpsClosePositionBottomSheetSelectorsIDs.AMOUNT_DISPLAY_TOGGLE,
      ),
    );

    expect(
      screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
    ).toHaveTextContent('0,5');
  });

  it('shows a German limit price draft with one currency symbol', async () => {
    I18n.locale = 'de';
    renderCloseSheet({ limitOrderFlag: true });
    fireEvent.press(
      await screen.findByTestId(
        PerpsClosePositionBottomSheetSelectorsIDs.ORDER_TYPE_BUTTON,
      ),
    );
    const pressKeys = (keys: (keyof typeof KeypadTestIds)[]) =>
      keys.forEach((key) =>
        fireEvent.press(screen.getByTestId(KeypadTestIds[key])),
      );

    pressKeys(['KEY_2', 'KEY_6', 'KEY_0', 'KEY_0', 'KEY_DOT']);
    expect(
      screen.getByTestId(
        PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRICE_INPUT,
      ),
    ).toHaveTextContent('2.600,');
    expect(
      screen.getByTestId(
        PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRICE_CURRENCY,
      ),
    ).toHaveTextContent('$');

    pressKeys(['KEY_5', 'KEY_0']);
    expect(
      screen.getByTestId(
        PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRICE_INPUT,
      ),
    ).toHaveTextContent('2.600,50');
    expect(
      screen.getByTestId(
        PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRICE_CURRENCY,
      ),
    ).toHaveTextContent('$');
    expect(
      screen.getByTestId(
        PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRICE_ROW,
      ).props.accessibilityLabel,
    ).toBe(`${strings('perps.order.limit_price')}, 2.600,50\u00a0$`);
  });

  it('closes at the default 300 bps slippage even when a tighter value is saved', async () => {
    const closePosition = Engine.context.PerpsController
      .closePosition as jest.Mock;
    renderCloseSheet({ perpsControllerState: { maxSlippageBps: 150 } });

    const confirmButton = await screen.findByTestId(
      PerpsClosePositionBottomSheetSelectorsIDs.CONFIRM_BUTTON,
    );
    await waitFor(() => {
      expect(confirmButton).not.toBeDisabled();
    });

    fireEvent.press(confirmButton);

    await waitFor(() => {
      expect(closePosition).toHaveBeenCalledWith(
        expect.objectContaining({
          orderType: 'market',
          maxSlippageBps: 300,
          trackingData: expect.objectContaining({
            maxSlippageBps: 300,
            maxSlippageSource: 'default',
          }),
        }),
      );
    });
  });
});
