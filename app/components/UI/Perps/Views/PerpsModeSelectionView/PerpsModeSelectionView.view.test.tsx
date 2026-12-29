/**
 * Component view tests for PerpsModeSelectionView.
 * State-driven via Redux and stream overrides; no hook mocks.
 */
import '../../../../../../tests/component-view/mocks';

import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { PERPS_EVENT_VALUE } from '@metamask/perps-controller';
import Engine from '../../../../../core/Engine';
import { strings } from '../../../../../../locales/i18n';
import { DesignSystemBottomSheetMockSelectorsIDs } from '../../../../../../tests/component-view/designSystemBottomSheetMock.testIds';
import {
  renderPerpsView,
  type PerpsExtraRoute,
} from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import {
  createRouteParamsProbe,
  getRouteParamsProbeTestId,
} from '../../../../../../tests/component-view/render';
import { PerpsModeSelectionBottomSheetSelectorsIDs } from '../../Perps.testIds';
import Routes from '../../../../../constants/navigation/Routes';
import PerpsModeSelectionView from './PerpsModeSelectionView';

const readLandedParams = async (routeName: string) => {
  const probe = await screen.findByTestId(getRouteParamsProbeTestId(routeName));
  return JSON.parse(String(probe.props.children)) as Record<string, unknown>;
};

const proModeEnabledFlags = {
  perpsProModeEnabled: {
    enabled: true,
    minimumVersion: '0.0.0',
  },
};

/**
 * Backdrop dismiss. The shared design-system sheet stub renders a pressable
 * close control that runs this screen's `goBack` (`handleClose`): dismiss and
 * continue as the pre-selected mode.
 */
const dismissModeChooser = () => {
  fireEvent.press(
    screen.getByTestId(DesignSystemBottomSheetMockSelectorsIDs.CLOSE),
  );
};

describe('PerpsModeSelectionView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders the sheet with title, subtitle, and both Lite and Pro options', async () => {
    renderPerpsView(
      PerpsModeSelectionView as unknown as React.ComponentType,
      Routes.PERPS.MODALS.MODE_SELECTION,
    );

    // Title and subtitle
    expect(
      await screen.findByText(strings('perps.mode.selection_title')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('perps.mode.selection_subtitle')),
    ).toBeOnTheScreen();

    // Both mode options present
    expect(screen.getByText(strings('perps.mode.lite'))).toBeOnTheScreen();
    expect(screen.getByText(strings('perps.mode.pro'))).toBeOnTheScreen();

    // Sheet container
    expect(
      screen.getByTestId(PerpsModeSelectionBottomSheetSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
  });

  it('pressing Lite calls setPerpsMode with "lite"', async () => {
    const setPerpsMode = jest.mocked(
      Engine.context.PerpsController.setPerpsMode,
    );

    renderPerpsView(
      PerpsModeSelectionView as unknown as React.ComponentType,
      Routes.PERPS.MODALS.MODE_SELECTION,
      { initialParams: { entry: 'market' } },
    );

    fireEvent.press(
      await screen.findByTestId(
        PerpsModeSelectionBottomSheetSelectorsIDs.LITE_OPTION,
      ),
    );

    await waitFor(() => {
      expect(setPerpsMode).toHaveBeenCalledWith('lite');
    });
    expect(setPerpsMode).toHaveBeenCalledTimes(1);
  });

  it('pressing Pro calls setPerpsMode with "pro"', async () => {
    const setPerpsMode = jest.mocked(
      Engine.context.PerpsController.setPerpsMode,
    );

    renderPerpsView(
      PerpsModeSelectionView as unknown as React.ComponentType,
      Routes.PERPS.MODALS.MODE_SELECTION,
      { initialParams: { entry: 'market' } },
    );

    fireEvent.press(
      await screen.findByTestId(
        PerpsModeSelectionBottomSheetSelectorsIDs.PRO_OPTION,
      ),
    );

    await waitFor(() => {
      expect(setPerpsMode).toHaveBeenCalledWith('pro');
    });
    expect(setPerpsMode).toHaveBeenCalledTimes(1);
  });

  describe('Pro selection routing', () => {
    const renderTradeChooser = (
      flags: Record<string, { enabled: boolean; minimumVersion: string }>,
      routes: string[],
    ) => {
      renderPerpsView(
        PerpsModeSelectionView as unknown as React.ComponentType,
        Routes.PERPS.MODALS.MODE_SELECTION,
        {
          mainMount: 'perps-modal',
          overrides: {
            engine: {
              backgroundState: {
                RemoteFeatureFlagController: {
                  remoteFeatureFlags: flags,
                },
              },
            },
          },
          extraRoutes: routes.map(
            (name): PerpsExtraRoute => ({
              name,
              mount: 'perps-root',
              Component: createRouteParamsProbe(
                name,
              ) as React.ComponentType<unknown>,
            }),
          ),
        },
      );
    };

    it('opens the market list for a Trade-menu Pro selection', async () => {
      renderTradeChooser(proModeEnabledFlags, [Routes.PERPS.MARKET_LIST]);

      fireEvent.press(
        await screen.findByTestId(
          PerpsModeSelectionBottomSheetSelectorsIDs.PRO_OPTION,
        ),
      );

      expect(await readLandedParams(Routes.PERPS.MARKET_LIST)).toEqual(
        expect.objectContaining({
          source: PERPS_EVENT_VALUE.SOURCE.TRADE_MENU_ACTION,
          showWatchlistOnly: false,
          defaultMarketTypeFilter: 'all',
        }),
      );
    });

    it('lands on Perps Home when a Trade-menu selection stays on Lite', async () => {
      renderTradeChooser(proModeEnabledFlags, [Routes.PERPS.PERPS_HOME]);

      fireEvent.press(
        await screen.findByTestId(
          PerpsModeSelectionBottomSheetSelectorsIDs.LITE_OPTION,
        ),
      );

      await screen.findByTestId(
        getRouteParamsProbeTestId(Routes.PERPS.PERPS_HOME),
      );
    });

    it('lands on Perps Home when the Trade-menu chooser is dismissed', async () => {
      renderTradeChooser(proModeEnabledFlags, [Routes.PERPS.PERPS_HOME]);

      await screen.findByTestId(
        PerpsModeSelectionBottomSheetSelectorsIDs.LITE_OPTION,
      );
      dismissModeChooser();

      await screen.findByTestId(
        getRouteParamsProbeTestId(Routes.PERPS.PERPS_HOME),
      );
    });

    it('falls back to Perps Home when Pro is selected but the Pro-mode flag is off', async () => {
      renderTradeChooser(
        { perpsProModeEnabled: { enabled: false, minimumVersion: '0.0.0' } },
        [Routes.PERPS.PERPS_HOME],
      );

      fireEvent.press(
        await screen.findByTestId(
          PerpsModeSelectionBottomSheetSelectorsIDs.PRO_OPTION,
        ),
      );

      await screen.findByTestId(
        getRouteParamsProbeTestId(Routes.PERPS.PERPS_HOME),
      );
    });
  });
});
