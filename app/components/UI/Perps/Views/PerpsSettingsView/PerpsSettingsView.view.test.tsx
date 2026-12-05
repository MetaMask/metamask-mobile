/**
 * Component view tests for PerpsSettingsView.
 * State-driven via Redux; no hook mocks.
 */
import '../../../../../../tests/component-view/mocks';

import React, { useEffect, type ComponentType } from 'react';
import { Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller';
import { strings } from '../../../../../../locales/i18n';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import Routes from '../../../../../constants/navigation/Routes';
import { analytics } from '../../../../../util/analytics/analytics';
import {
  createRouteParamsProbe,
  getRouteParamsProbeTestId,
} from '../../../../../../tests/component-view/render';
import { renderPerpsView } from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import type { DeepPartial } from '../../../../../util/test/renderWithProvider';
import type { RootState } from '../../../../../reducers';
import PerpsSettingsView, {
  PERPS_SETTINGS_SCREEN_TYPE,
  PERPS_SETTINGS_TEST_IDS,
} from './PerpsSettingsView';

const JOURNEY_START = 'PerpsSettingsJourneyStart';
const JOURNEY_START_ID = 'perps-settings-journey-start';

let hasOpenedSettings = false;
let hasSettingsLeft = false;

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

const lighterFlags = (enabled: boolean): DeepPartial<RootState> => ({
  engine: {
    backgroundState: {
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          perpsLighterProviderEnabled: {
            enabled,
            minimumVersion: '0.0.0',
          },
          perpsFeedbackEnabled: {
            enabled: true,
            minimumVersion: '0.0.0',
          },
        },
      },
    },
  },
});

const renderSettingsJourney = (
  enabled: boolean,
): ReturnType<typeof renderPerpsView> => {
  hasOpenedSettings = false;
  hasSettingsLeft = false;
  return renderPerpsView(JourneyStart, JOURNEY_START, {
    overrides: lighterFlags(enabled),
    extraRoutes: [
      {
        name: Routes.PERPS.SETTINGS,
        Component: SettingsRoute,
      },
      {
        name: Routes.PERPS.TUTORIAL,
        Component: createRouteParamsProbe(
          Routes.PERPS.TUTORIAL,
        ) as ComponentType<unknown>,
      },
      { name: Routes.WEBVIEW.MAIN },
      {
        name: Routes.MODAL.ROOT_MODAL_FLOW,
        Component: createRouteParamsProbe(
          Routes.MODAL.ROOT_MODAL_FLOW,
        ) as ComponentType<unknown>,
      },
    ],
  });
};

describe('PerpsSettingsView', () => {
  const previousLighterFlag = process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED;
  let trackEventSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED = 'true';
    trackEventSpy = jest
      .spyOn(analytics, 'trackEvent')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    trackEventSpy.mockRestore();
    if (previousLighterFlag === undefined) {
      delete process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED;
    } else {
      process.env.MM_PERPS_LIGHTER_PROVIDER_ENABLED = previousLighterFlag;
    }
  });

  it('shows the More links and records a settings screen view', async () => {
    renderSettingsJourney(true);

    expect(
      await screen.findByText(strings('perps.settings.title')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PERPS_SETTINGS_TEST_IDS.SUPPORT),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PERPS_SETTINGS_TEST_IDS.FEEDBACK),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PERPS_SETTINGS_TEST_IDS.LEARN_MORE),
    ).toBeOnTheScreen();
    expect(trackEventSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Perp Screen Viewed',
        properties: expect.objectContaining({
          [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: PERPS_SETTINGS_SCREEN_TYPE,
        }),
      }),
    );
  });

  it('opens the perps tutorial from Learn more with the settings source', async () => {
    renderSettingsJourney(true);

    fireEvent.press(
      await screen.findByTestId(PERPS_SETTINGS_TEST_IDS.LEARN_MORE),
    );

    const probe = await screen.findByTestId(
      getRouteParamsProbeTestId(Routes.PERPS.TUTORIAL),
    );
    expect(JSON.parse(probe.props.children as string)).toEqual({
      source: PERPS_SETTINGS_SCREEN_TYPE,
    });
    expect(trackEventSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Perp UI Interaction',
        properties: expect.objectContaining({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.TUTORIAL,
          [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]: PERPS_SETTINGS_SCREEN_TYPE,
        }),
      }),
    );
  });

  it('opens the feedback webview from Give feedback', async () => {
    renderSettingsJourney(true);

    fireEvent.press(
      await screen.findByTestId(PERPS_SETTINGS_TEST_IDS.FEEDBACK),
    );

    expect(
      await screen.findByTestId(`route-${Routes.WEBVIEW.MAIN}`),
    ).toBeOnTheScreen();
    expect(trackEventSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Perp UI Interaction',
        properties: expect.objectContaining({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.GIVE_FEEDBACK,
          [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]: PERPS_SETTINGS_SCREEN_TYPE,
        }),
      }),
    );
  });

  it('opens the support consent sheet from Contact support', async () => {
    renderSettingsJourney(true);

    fireEvent.press(await screen.findByTestId(PERPS_SETTINGS_TEST_IDS.SUPPORT));

    const probe = await screen.findByTestId(
      getRouteParamsProbeTestId(Routes.MODAL.ROOT_MODAL_FLOW),
    );
    expect(JSON.parse(probe.props.children as string)).toEqual(
      expect.objectContaining({
        screen: Routes.MODAL.SUPPORT_CONSENT_SHEET,
      }),
    );
    expect(trackEventSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Perp UI Interaction',
        properties: expect.objectContaining({
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.CONTACT_SUPPORT,
          [PERPS_EVENT_PROPERTY.LOCATION]: PERPS_SETTINGS_SCREEN_TYPE,
        }),
      }),
    );
  });

  it('goes back to the screen that opened settings', async () => {
    renderSettingsJourney(true);

    expect(
      await screen.findByTestId(PERPS_SETTINGS_TEST_IDS.SCREEN),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(PERPS_SETTINGS_TEST_IDS.BACK));

    await waitFor(() =>
      expect(
        screen.queryByTestId(PERPS_SETTINGS_TEST_IDS.SCREEN),
      ).not.toBeOnTheScreen(),
    );
    expect(screen.getByTestId(JOURNEY_START_ID)).toBeOnTheScreen();
  });

  it('leaves without rendering or tracking a view when Lighter is off', async () => {
    renderSettingsJourney(false);

    await waitFor(() => expect(hasSettingsLeft).toBe(true));

    expect(screen.getByTestId(JOURNEY_START_ID)).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PERPS_SETTINGS_TEST_IDS.SCREEN),
    ).not.toBeOnTheScreen();
    expect(trackEventSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Perp Screen Viewed',
        properties: expect.objectContaining({
          [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: PERPS_SETTINGS_SCREEN_TYPE,
        }),
      }),
    );
  });
});
