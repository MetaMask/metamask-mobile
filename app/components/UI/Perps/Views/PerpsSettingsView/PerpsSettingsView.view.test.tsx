/**
 * Component view tests for Perps settings.
 * The screen exists only while Lighter can be chosen; it leaves otherwise.
 */
import '../../../../../../tests/component-view/mocks';

import React, { useEffect, type ComponentType } from 'react';
import { Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react-native';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import PerpsSettingsView from './PerpsSettingsView';
import Engine from '../../../../../core/Engine';
import Routes from '../../../../../constants/navigation/Routes';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import {
  createRouteParamsProbe,
  getRouteParamsProbeTestId,
  SupportConsentRootModalFlow,
} from '../../../../../../tests/component-view/render';
import { SUPPORT_CONSENT_SHEET_TEST_IDS } from '../../../SupportConsentSheet/SupportConsentSheet.testIds';
import { FEEDBACK_CONFIG, SUPPORT_CONFIG } from '../../constants/perpsConfig';
import type { DeepPartial } from '../../../../../util/test/renderWithProvider';
import type { RootState } from '../../../../../reducers';
import { strings } from '../../../../../../locales/i18n';
import {
  renderPerpsSettingsView,
  renderPerpsView,
} from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import { withLighterBuildEnabled } from '../../../../../../tests/component-view/helpers/perpsViewTestHelpers';
import {
  PerpsDefaultExchangeSheetSelectorsIDs,
  PerpsSettingsViewSelectorsIDs,
} from '../../Perps.testIds';

const JOURNEY_START = 'PerpsSettingsJourneyStart';
const JOURNEY_START_ID = 'perps-settings-journey-start';

let hasOpenedSettings = false;
let hasSettingsLeft = false;

/** Opens settings once, so settings has a screen to leave back to. */
const JourneyStart = (): React.JSX.Element => {
  const navigation = useNavigation<AppNavigationProp>();
  useEffect(() => {
    if (hasOpenedSettings) {
      return;
    }
    hasOpenedSettings = true;
    navigation.navigate(Routes.PERPS.SETTINGS);
  }, [navigation]);
  return <Text testID={JOURNEY_START_ID} />;
};

/** Settings route that records when it is popped off the stack. */
const SettingsRoute = (): React.JSX.Element => {
  useEffect(
    () => (): void => {
      hasSettingsLeft = true;
    },
    [],
  );
  return <PerpsSettingsView />;
};

const lighterFlag = {
  enabled: true,
  minimumVersion: '0.0.0',
};

const settingsState = (
  lighterEnabled: boolean,
  perps: Record<string, unknown> = {},
  extraRemoteFlags: Record<string, unknown> = {},
): DeepPartial<RootState> => ({
  engine: {
    backgroundState: {
      PerpsController: {
        isEligible: true,
        isFirstTimeUser: { mainnet: false, testnet: false },
        ...perps,
      },
      ...(lighterEnabled || Object.keys(extraRemoteFlags).length > 0
        ? {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                ...(lighterEnabled
                  ? { perpsLighterProviderEnabled: lighterFlag }
                  : {}),
                ...extraRemoteFlags,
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
  withLighterBuildEnabled();

  afterEach(() => {
    delete (Engine.context.PerpsController as MockablePerpsController)
      .setDefaultProvider;
    cleanup();
  });

  it('shows Hyperliquid in the default exchange row with no header Save', async () => {
    renderPerpsSettingsView({ overrides: settingsState(true) });

    await waitFor(() =>
      expect(
        screen.getByTestId(PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE),
      ).toHaveTextContent(/Hyperliquid/),
    );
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

    await waitFor(() =>
      expect(
        screen.getByTestId(PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE),
      ).toHaveTextContent(/Lighter/),
    );
  });

  it('leaves without rendering or tracking a view when Lighter is off', async () => {
    const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
    hasOpenedSettings = false;
    hasSettingsLeft = false;
    renderPerpsView(JourneyStart, JOURNEY_START, {
      overrides: settingsState(
        false,
        {},
        {
          perpsLighterProviderEnabled: {
            enabled: false,
            minimumVersion: '0.0.0',
          },
        },
      ),
      extraRoutes: [{ name: Routes.PERPS.SETTINGS, Component: SettingsRoute }],
    });

    await waitFor(() => expect(hasSettingsLeft).toBe(true));

    expect(screen.getByTestId(JOURNEY_START_ID)).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsSettingsViewSelectorsIDs.CONTAINER),
    ).toBeNull();
    expect(trackEventSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.PERPS_SCREEN_VIEWED.category,
        properties: expect.objectContaining({
          [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: 'perps_settings',
        }),
      }),
    );
    trackEventSpy.mockRestore();
  });

  it('opens the comparison table without a Save button', async () => {
    renderPerpsSettingsView({ overrides: settingsState(true) });

    fireEvent.press(
      await screen.findByTestId(PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE),
    );

    await waitFor(() =>
      expect(
        screen.getByTestId(PerpsDefaultExchangeSheetSelectorsIDs.TABLE),
      ).toBeOnTheScreen(),
    );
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

  it('names the Lighter fee unavailable when its quote fails', async () => {
    // A fee read that fails leaves the fee unknown: the cell names the state
    // instead of the loading marker or a zero.
    (
      Engine.context.PerpsController.calculateFees as jest.Mock
    ).mockRejectedValue(new Error('Lighter fee quote unavailable'));

    renderPerpsSettingsView({ overrides: settingsState(true) });
    fireEvent.press(
      await screen.findByTestId(PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE),
    );

    expect(
      await screen.findByTestId(
        `${PerpsDefaultExchangeSheetSelectorsIDs.STAT}-lighter-fee`,
      ),
    ).toHaveTextContent(strings('perps.settings.fee_unavailable'));
  });

  it('names the exchange columns as the design spells them', async () => {
    renderPerpsSettingsView({ overrides: settingsState(true) });

    fireEvent.press(
      await screen.findByTestId(PerpsSettingsViewSelectorsIDs.DEFAULT_EXCHANGE),
    );

    expect(
      await screen.findByTestId(
        `${PerpsDefaultExchangeSheetSelectorsIDs.COLUMN}-hyperliquid`,
      ),
    ).toHaveTextContent(/Hyperliquid/);
    expect(
      screen.getByTestId(
        `${PerpsDefaultExchangeSheetSelectorsIDs.COLUMN}-lighter`,
      ),
    ).toHaveTextContent(/Lighter/);
    expect(screen.queryByText('HyperLiquid')).toBeNull();
  });

  it('saves and closes the sheet when an exchange is picked', async () => {
    const setDefaultProvider = mockSetDefaultProvider();
    const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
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
    expect(trackEventSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.PERPS_UI_INTERACTION.category,
        properties: expect.objectContaining({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            // oxlint-disable-next-line typescript/no-deprecated
            PERPS_EVENT_VALUE.INTERACTION_TYPE.SETTING_CHANGED,
          [PERPS_EVENT_PROPERTY.PROVIDER]: 'lighter',
        }),
      }),
    );
    trackEventSpy.mockRestore();
  });

  it('keeps the sheet open on the saved exchange when saving fails', async () => {
    const setDefaultProvider = mockSetDefaultProvider();
    setDefaultProvider.mockReturnValue({ success: false });
    const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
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
    // The bottom sheet closes asynchronously after a successful save. Flush
    // first, so a rejected save that wrongly closed it would already be gone.
    await act(async () => undefined);
    expect(
      screen.getByTestId(PerpsDefaultExchangeSheetSelectorsIDs.SHEET),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsDefaultExchangeSheetSelectorsIDs.TABLE),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(
        `${PerpsDefaultExchangeSheetSelectorsIDs.COLUMN}-lighter`,
      ),
    ).toHaveProp('accessibilityState', { checked: false });
    expect(trackEventSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({
        properties: expect.objectContaining({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            // oxlint-disable-next-line typescript/no-deprecated
            PERPS_EVENT_VALUE.INTERACTION_TYPE.SETTING_CHANGED,
        }),
      }),
    );
    trackEventSpy.mockRestore();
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

  describe('settings actions', () => {
    const settingsRoutes = [
      {
        name: Routes.WEBVIEW.MAIN,
        Component: createRouteParamsProbe(
          Routes.WEBVIEW.MAIN,
        ) as ComponentType<unknown>,
      },
      {
        name: Routes.PERPS.TUTORIAL,
        Component: createRouteParamsProbe(
          Routes.PERPS.TUTORIAL,
        ) as ComponentType<unknown>,
      },
      {
        name: Routes.MODAL.ROOT_MODAL_FLOW,
        Component: SupportConsentRootModalFlow as ComponentType<unknown>,
      },
    ];

    const readRouteParams = (routeName: string): unknown =>
      JSON.parse(
        String(
          screen.getByTestId(getRouteParamsProbeTestId(routeName)).props
            .children,
        ),
      );

    let trackEventSpy: jest.SpyInstance;

    beforeEach(() => {
      trackEventSpy = jest.spyOn(analytics, 'trackEvent');
    });

    afterEach(() => {
      trackEventSpy.mockRestore();
    });

    it('tracks the settings screen view', async () => {
      renderPerpsSettingsView({ overrides: settingsState(true) });

      await waitFor(() => {
        expect(trackEventSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            name: MetaMetricsEvents.PERPS_SCREEN_VIEWED.category,
            properties: expect.objectContaining({
              [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: 'perps_settings',
            }),
          }),
        );
      });
    });

    it('opens the support page after consent and tracks Contact support from settings', async () => {
      renderPerpsSettingsView({
        overrides: settingsState(true),
        extraRoutes: settingsRoutes,
      });

      fireEvent.press(
        await screen.findByTestId(PerpsSettingsViewSelectorsIDs.SUPPORT_BUTTON),
      );
      fireEvent.press(
        await screen.findByTestId(SUPPORT_CONSENT_SHEET_TEST_IDS.REJECT),
      );

      await waitFor(() =>
        expect(
          screen.getByTestId(getRouteParamsProbeTestId(Routes.WEBVIEW.MAIN)),
        ).toBeOnTheScreen(),
      );
      expect(readRouteParams(Routes.WEBVIEW.MAIN)).toEqual({
        screen: Routes.WEBVIEW.SIMPLE,
        params: {
          url: SUPPORT_CONFIG.Url,
          title: strings(SUPPORT_CONFIG.TitleKey),
        },
      });
      expect(trackEventSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEvents.PERPS_UI_INTERACTION.category,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
              PERPS_EVENT_VALUE.INTERACTION_TYPE.CONTACT_SUPPORT,
            [PERPS_EVENT_PROPERTY.LOCATION]: 'perps_settings',
          }),
        }),
      );
    });

    it('opens the feedback page and tracks Give feedback from settings', async () => {
      renderPerpsSettingsView({
        overrides: settingsState(
          true,
          {},
          {
            perpsFeedbackEnabled: { enabled: true, minimumVersion: '0.0.0' },
          },
        ),
        extraRoutes: settingsRoutes,
      });

      fireEvent.press(
        await screen.findByTestId(
          PerpsSettingsViewSelectorsIDs.FEEDBACK_BUTTON,
        ),
      );

      await waitFor(() =>
        expect(
          screen.getByTestId(getRouteParamsProbeTestId(Routes.WEBVIEW.MAIN)),
        ).toBeOnTheScreen(),
      );
      expect(readRouteParams(Routes.WEBVIEW.MAIN)).toEqual({
        screen: Routes.WEBVIEW.SIMPLE,
        params: {
          url: FEEDBACK_CONFIG.Url,
          title: strings(FEEDBACK_CONFIG.TitleKey),
        },
      });
      expect(trackEventSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          name: MetaMetricsEvents.PERPS_UI_INTERACTION.category,
          properties: expect.objectContaining({
            [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
              PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
            [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
              PERPS_EVENT_VALUE.BUTTON_CLICKED.GIVE_FEEDBACK,
            [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]: 'perps_settings',
          }),
        }),
      );
    });

    it('hides Give feedback when the feedback flag is off', async () => {
      renderPerpsSettingsView({ overrides: settingsState(true) });

      await waitFor(() =>
        expect(
          screen.getByTestId(PerpsSettingsViewSelectorsIDs.LEARN_MORE_BUTTON),
        ).toBeOnTheScreen(),
      );
      expect(
        screen.queryByTestId(PerpsSettingsViewSelectorsIDs.FEEDBACK_BUTTON),
      ).toBeNull();
    });

    it('opens the tutorial from Learn more with the settings source', async () => {
      renderPerpsSettingsView({
        overrides: settingsState(true),
        extraRoutes: settingsRoutes,
      });

      fireEvent.press(
        await screen.findByTestId(
          PerpsSettingsViewSelectorsIDs.LEARN_MORE_BUTTON,
        ),
      );

      await waitFor(() =>
        expect(
          screen.getByTestId(getRouteParamsProbeTestId(Routes.PERPS.TUTORIAL)),
        ).toBeOnTheScreen(),
      );
      expect(readRouteParams(Routes.PERPS.TUTORIAL)).toEqual({
        source: 'perps_settings',
      });
    });
  });
});
