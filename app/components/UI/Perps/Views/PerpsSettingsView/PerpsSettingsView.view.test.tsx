/**
 * Component view tests for Perps settings.
 * The default-exchange row is shown only while Lighter can be chosen.
 */
import '../../../../../../tests/component-view/mocks';

import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react-native';
import Engine from '../../../../../core/Engine';
import type { DeepPartial } from '../../../../../util/test/renderWithProvider';
import type { RootState } from '../../../../../reducers';
import { strings } from '../../../../../../locales/i18n';
import { renderPerpsSettingsView } from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import {
  PerpsDefaultExchangeSheetSelectorsIDs,
  PerpsSettingsViewSelectorsIDs,
} from '../../Perps.testIds';

const lighterFlag = {
  enabled: true,
  minimumVersion: '0.0.0',
};

const settingsState = (
  lighterEnabled: boolean,
  perps: Record<string, unknown> = {},
): DeepPartial<RootState> => ({
  engine: {
    backgroundState: {
      PerpsController: {
        isEligible: true,
        isFirstTimeUser: { mainnet: false, testnet: false },
        ...perps,
      },
      ...(lighterEnabled
        ? {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                perpsLighterProviderEnabled: lighterFlag,
              },
            },
          }
        : {}),
    },
  },
});

type MockablePerpsController = Partial<
  Pick<typeof Engine.context.PerpsController, 'setDefaultProvider'>
>;

const mockSetDefaultProvider = (): jest.Mock => {
  const setDefaultProvider = jest.fn().mockReturnValue({
    success: true,
    defaultProvider: 'lighter',
  });
  (
    Engine.context.PerpsController as MockablePerpsController
  ).setDefaultProvider = setDefaultProvider;
  return setDefaultProvider;
};

describe('PerpsSettingsView', () => {
  afterEach(() => {
    delete (Engine.context.PerpsController as MockablePerpsController)
      .setDefaultProvider;
    cleanup();
  });

  it('shows Hyperliquid in the default exchange row with no header Save', async () => {
    renderPerpsSettingsView({ overrides: settingsState(true) });

    expect(
      await screen.findByTestId(PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE),
    ).toHaveTextContent(/HyperLiquid/);
    expect(
      screen.getByTestId(
        PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE_CHEVRON,
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText(strings('perps.settings.save'))).toBeNull();
  });

  it('shows the saved default exchange', async () => {
    renderPerpsSettingsView({
      overrides: settingsState(true, {
        defaultProvider: 'lighter',
        hasExplicitDefaultProviderSelection: true,
      }),
    });

    expect(
      await screen.findByTestId(PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE),
    ).toHaveTextContent(/Lighter/);
  });

  it('hides the default exchange row when Lighter is off', async () => {
    renderPerpsSettingsView({ overrides: settingsState(false) });

    expect(
      await screen.findByTestId(PerpsSettingsViewSelectorsIDs.SUPPORT_BUTTON),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE),
    ).toBeNull();
  });

  it('opens the comparison table without a Save button', async () => {
    renderPerpsSettingsView({ overrides: settingsState(true) });

    fireEvent.press(
      await screen.findByTestId(PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE),
    );

    expect(
      await screen.findByTestId(PerpsDefaultExchangeSheetSelectorsIDs.TABLE),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('perps.settings.your_default')),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsDefaultExchangeSheetSelectorsIDs.SAVE),
    ).toBeNull();
    expect(
      screen.getByTestId(
        `${PerpsDefaultExchangeSheetSelectorsIDs.STAT}-lighter-markets`,
      ),
    ).toHaveTextContent('—');
  });

  it('saves and closes the sheet when an exchange is picked', async () => {
    const setDefaultProvider = mockSetDefaultProvider();
    renderPerpsSettingsView({ overrides: settingsState(true) });

    fireEvent.press(
      await screen.findByTestId(PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE),
    );
    fireEvent.press(
      await screen.findByTestId(
        `${PerpsDefaultExchangeSheetSelectorsIDs.COLUMN}-lighter`,
      ),
    );

    expect(setDefaultProvider).toHaveBeenCalledWith('lighter');
    await waitFor(() => {
      expect(
        screen.queryByTestId(PerpsDefaultExchangeSheetSelectorsIDs.SHEET),
      ).toBeNull();
    });
    expect(
      screen.getByTestId(PerpsSettingsViewSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
  });

  it('keeps the sheet open on the saved exchange when saving fails', async () => {
    const setDefaultProvider = mockSetDefaultProvider();
    setDefaultProvider.mockReturnValue({ success: false });
    renderPerpsSettingsView({ overrides: settingsState(true) });

    fireEvent.press(
      await screen.findByTestId(PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE),
    );
    fireEvent.press(
      await screen.findByTestId(
        `${PerpsDefaultExchangeSheetSelectorsIDs.COLUMN}-lighter`,
      ),
    );

    expect(setDefaultProvider).toHaveBeenCalledWith('lighter');
    expect(
      screen.getByTestId(PerpsDefaultExchangeSheetSelectorsIDs.TABLE),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(
        `${PerpsDefaultExchangeSheetSelectorsIDs.COLUMN}-lighter`,
      ),
    ).toHaveProp('accessibilityState', { checked: false });
  });

  it('saves when the exchange radio is pressed', async () => {
    const setDefaultProvider = mockSetDefaultProvider();
    renderPerpsSettingsView({ overrides: settingsState(true) });

    fireEvent.press(
      await screen.findByTestId(PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE),
    );
    // The radio is hidden from assistive tech (the column is the radio), but
    // it stays touchable, so the press must still save.
    fireEvent.press(
      await screen.findByTestId(
        `${PerpsDefaultExchangeSheetSelectorsIDs.RADIO}-lighter`,
        { includeHiddenElements: true },
      ),
    );

    expect(setDefaultProvider).toHaveBeenCalledWith('lighter');
  });
});
