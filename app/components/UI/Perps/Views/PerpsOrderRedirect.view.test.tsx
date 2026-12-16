/**
 * Component view tests for PerpsOrderRedirect.
 * Verifies the loading state and the deposit+navigate flow.
 * State-driven via Redux and stream overrides; no hook mocks.
 */
import '../../../../../tests/component-view/mocks';

import type { ComponentType } from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import Engine from '../../../../core/Engine';
import { updateBgState } from '../../../../core/redux/slices/engine';
import { renderPerpsView } from '../../../../../tests/component-view/renderers/perpsViewRenderer';
import {
  createRouteParamsProbe,
  getRouteParamsProbeTestId,
} from '../../../../../tests/component-view/render';
import {
  PerpsLoaderSelectorsIDs,
  PerpsTradeSheetSelectorsIDs,
} from '../Perps.testIds';
import Routes from '../../../../constants/navigation/Routes';
import { strings } from '../../../../../locales/i18n';
import PerpsOrderRedirect from './PerpsOrderRedirect';
import { PerpsConfirmScreen } from '../routes';

const defaultParams = {
  direction: 'long' as const,
  asset: 'ETH',
  fromTokenDetails: false,
  transactionActiveAbTests: {},
};

describe('PerpsOrderRedirect', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Restore default implementation so the call-count test works correctly
    jest
      .mocked(Engine.context.PerpsController.depositWithOrder)
      .mockResolvedValue({
        result: Promise.resolve('0xcomponent-view-deposit'),
      });
  });

  it('always renders the inline loader', async () => {
    // Prevent depositWithOrder from resolving so the loader stays on screen
    jest
      .mocked(Engine.context.PerpsController.depositWithOrder)
      .mockReturnValue(new Promise<never>(() => undefined));

    renderPerpsView(
      PerpsOrderRedirect as unknown as React.ComponentType,
      Routes.PERPS.ORDER_REDIRECT,
      {
        initialParams: defaultParams,
        extraRoutes: [
          {
            name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
          },
        ],
      },
    );

    expect(
      await screen.findByTestId(PerpsLoaderSelectorsIDs.INLINE),
    ).toBeOnTheScreen();
  });

  it('shows Preparing order message in the loader', async () => {
    // Prevent depositWithOrder from resolving so the loader stays on screen
    jest
      .mocked(Engine.context.PerpsController.depositWithOrder)
      .mockReturnValue(new Promise<never>(() => undefined));

    renderPerpsView(
      PerpsOrderRedirect as unknown as React.ComponentType,
      Routes.PERPS.ORDER_REDIRECT,
      {
        initialParams: defaultParams,
        extraRoutes: [
          {
            name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
          },
        ],
      },
    );

    expect(await screen.findByText('Preparing order...')).toBeOnTheScreen();
  });

  it('shows a non-blocking pending indicator while a forced sheet connects', async () => {
    jest
      .mocked(Engine.context.PerpsController.depositWithOrder)
      .mockReturnValue(new Promise<never>(() => undefined));

    renderPerpsView(
      PerpsOrderRedirect as unknown as React.ComponentType,
      Routes.PERPS.ORDER_REDIRECT,
      {
        initialParams: { ...defaultParams, useBottomSheet: true },
        extraRoutes: [
          {
            name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
          },
        ],
      },
    );

    await waitFor(() => {
      expect(
        Engine.context.PerpsController.depositWithOrder,
      ).toHaveBeenCalled();
    });
    expect(
      await screen.findByTestId(PerpsLoaderSelectorsIDs.INLINE),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId(PerpsLoaderSelectorsIDs.FULLSCREEN)).toBeNull();
    expect(screen.getByText('Preparing order...')).toBeOnTheScreen();
  });

  it('calls depositWithOrder once when connected and initialized', async () => {
    const depositWithOrder = Engine.context.PerpsController
      .depositWithOrder as jest.Mock;

    renderPerpsView(
      PerpsOrderRedirect as unknown as React.ComponentType,
      Routes.PERPS.ORDER_REDIRECT,
      {
        initialParams: defaultParams,
        extraRoutes: [
          {
            name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
          },
        ],
      },
    );

    await waitFor(() => {
      expect(depositWithOrder).toHaveBeenCalledTimes(1);
    });
  });

  it('replaces the redirect with balance order for Lighter without a deposit', async () => {
    renderPerpsView(PerpsOrderRedirect, Routes.PERPS.ORDER_REDIRECT, {
      initialParams: defaultParams,
      overrides: {
        engine: {
          backgroundState: { PerpsController: { activeProvider: 'lighter' } },
        },
      },
      extraRoutes: [{ name: Routes.PERPS.BALANCE_ORDER }],
    });

    expect(
      await screen.findByTestId(`route-${Routes.PERPS.BALANCE_ORDER}`),
    ).toBeOnTheScreen();
    expect(
      Engine.context.PerpsController.depositWithOrder,
    ).not.toHaveBeenCalled();
  });

  it('replaces the redirect with the balance order sheet for Lighter in place', async () => {
    renderPerpsView(PerpsOrderRedirect, Routes.PERPS.ORDER_REDIRECT, {
      initialParams: { ...defaultParams, useBottomSheet: true },
      overrides: {
        engine: {
          backgroundState: {
            PerpsController: {
              activeProvider: 'aggregated',
              effectiveProvider: 'lighter',
            },
          },
        },
      },
      extraRoutes: [
        {
          name: Routes.PERPS.BALANCE_ORDER,
          Component: createRouteParamsProbe(
            Routes.PERPS.BALANCE_ORDER,
          ) as ComponentType<unknown>,
        },
      ],
    });

    const probe = await screen.findByTestId(
      getRouteParamsProbeTestId(Routes.PERPS.BALANCE_ORDER),
    );
    expect(probe).toHaveTextContent(/"providerId":"lighter"/);
    expect(
      Engine.context.PerpsController.depositWithOrder,
    ).not.toHaveBeenCalled();
  });

  it('shows order row labels with the sheet skeleton before the deposit approval exists', async () => {
    jest
      .mocked(Engine.context.PerpsController.depositWithOrder)
      .mockReturnValue(new Promise<never>(() => undefined));

    renderPerpsView(PerpsOrderRedirect, Routes.PERPS.ORDER_REDIRECT, {
      initialParams: {
        ...defaultParams,
        useBottomSheet: true,
        stayOnCurrentScreen: true,
      },
      overrides: {
        engine: {
          backgroundState: {
            ApprovalController: undefined,
            TransactionController: { transactions: [] },
          },
        },
      },
      extraRoutes: [
        {
          name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
          Component: PerpsConfirmScreen as ComponentType<unknown>,
        },
      ],
    });

    await waitFor(() => {
      expect(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACEHOLDER),
      ).toBeOnTheScreen();
      for (const label of [
        strings('perps.order.leverage'),
        strings('perps.auto_close.title'),
        strings('confirm.label.pay_with'),
        strings('perps.order.margin'),
        strings('perps.order.liquidation_price'),
      ]) {
        expect(screen.getByText(label)).toBeOnTheScreen();
      }
    });
  });

  it('keeps the same sheet mounted when the approval replaces the skeleton', async () => {
    jest
      .mocked(Engine.context.PerpsController.depositWithOrder)
      .mockReturnValue(new Promise<never>(() => undefined));

    const { store } = renderPerpsView(
      PerpsOrderRedirect,
      Routes.PERPS.ORDER_REDIRECT,
      {
        initialParams: {
          ...defaultParams,
          useBottomSheet: true,
          stayOnCurrentScreen: true,
        },
        overrides: {
          engine: {
            backgroundState: { ApprovalController: undefined },
          },
        },
        extraRoutes: [
          {
            name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
            Component: PerpsConfirmScreen as ComponentType<unknown>,
          },
        ],
      },
    );

    await waitFor(() => {
      expect(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACEHOLDER),
      ).toBeOnTheScreen();
    });
    fireEvent(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACEHOLDER),
      'layout',
    );
    await waitFor(() => {
      expect(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
    });
    const sheet = screen.getByTestId(PerpsTradeSheetSelectorsIDs.SHEET);
    const transaction =
      store.getState().engine.backgroundState.TransactionController
        .transactions[0];
    const engineState = Engine as unknown as {
      state: Record<string, unknown>;
    };

    act(() => {
      engineState.state = {
        ...engineState.state,
        ApprovalController: {
          pendingApprovals: {
            [transaction.id]: {
              id: transaction.id,
              type: 'transaction',
              requestData: {},
            },
          },
        },
      };
      store.dispatch(updateBgState({ key: 'ApprovalController' }));
    });

    expect(
      Object.keys(
        store.getState().engine.backgroundState.ApprovalController
          .pendingApprovals,
      ),
    ).toHaveLength(1);
    await waitFor(() => {
      expect(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.CONTENT),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsTradeSheetSelectorsIDs.PLACEHOLDER),
      ).not.toBeOnTheScreen();
    });
    expect(screen.getByTestId(PerpsTradeSheetSelectorsIDs.SHEET)).toBe(sheet);
  });

  it('forwards stayOnCurrentScreen onto confirmations', async () => {
    renderPerpsView(PerpsOrderRedirect, Routes.PERPS.ORDER_REDIRECT, {
      initialParams: {
        ...defaultParams,
        useBottomSheet: true,
        stayOnCurrentScreen: true,
      },
      extraRoutes: [
        {
          name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
          Component: createRouteParamsProbe(
            Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
          ) as ComponentType<unknown>,
        },
      ],
    });

    expect(
      await screen.findByTestId(
        getRouteParamsProbeTestId(
          Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
        ),
      ),
    ).toHaveTextContent(/"stayOnCurrentScreen":true/);
  });
});
