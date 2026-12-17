/**
 * Component view tests for PerpsTutorialCarousel.
 * State-driven via Redux and stream overrides; no hook mocks.
 */
import '../../../../../../tests/component-view/mocks';

import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import Engine from '../../../../../core/Engine';
import Routes from '../../../../../constants/navigation/Routes';
import NavigationService from '../../../../../core/NavigationService';
import { strings } from '../../../../../../locales/i18n';
import {
  createEthMarketForViews,
  createFundedAccountForViews,
} from '../../../../../../tests/component-view/fixtures/perpsViewFixtures';
import { renderPerpsView } from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import {
  PerpsDefaultExchangeSheetSelectorsIDs,
  PerpsTutorialSelectorsIDs,
} from '../../Perps.testIds';
import PerpsTutorialCarousel from './PerpsTutorialCarousel';

const CONTINUE_DEBOUNCE_MS = 120;

type MockablePerpsController = Partial<
  Pick<typeof Engine.context.PerpsController, 'setDefaultProvider'>
>;

const firstTimeOverrides = (lighterEnabled: boolean) => ({
  engine: {
    backgroundState: {
      PerpsController: {
        isEligible: true,
        isFirstTimeUser: { mainnet: true, testnet: true },
      },
      RemoteFeatureFlagController: {
        remoteFeatureFlags: {
          perpsLighterProviderEnabled: {
            enabled: lighterEnabled,
            minimumVersion: '0.0.0',
          },
        },
      },
    },
  },
});

// The Continue button's double-tap guard is a ref-based 100ms timer with no
// UI signal, so there is no observable condition to await; this waits out the
// guard so the next loop iteration's press is not swallowed.
const waitForContinueDebounce = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, CONTINUE_DEBOUNCE_MS));
  });
};

const goToLastScreen = async () => {
  await waitFor(() =>
    expect(
      screen.getByText(strings('perps.tutorial.what_are_perps.title')),
    ).toBeOnTheScreen(),
  );

  const tutorialScreenTitles = [
    strings('perps.tutorial.go_long_or_short.title'),
    strings('perps.tutorial.choose_leverage.title'),
    strings('perps.tutorial.watch_liquidation.title'),
    strings('perps.tutorial.close_anytime.title'),
    strings('perps.tutorial.ready_to_trade.title'),
  ];

  for (const title of tutorialScreenTitles) {
    fireEvent.press(
      screen.getByTestId(PerpsTutorialSelectorsIDs.CONTINUE_BUTTON),
    );
    await waitForContinueDebounce();
    await waitFor(() => expect(screen.getByText(title)).toBeOnTheScreen());
  }
};

const setupFirstTimeTutorial = (lighterEnabled = true) => {
  const navigationDispatch = jest.fn();
  NavigationService.navigation = {
    navigate: jest.fn(),
    dispatch: navigationDispatch,
    reset: jest.fn(),
  } as never;

  renderPerpsView(
    PerpsTutorialCarousel as unknown as React.ComponentType,
    Routes.PERPS.TUTORIAL,
    {
      overrides: firstTimeOverrides(lighterEnabled),
      initialParams: { source: 'component_view' },
      streamOverrides: {
        account: createFundedAccountForViews('0'),
        positions: [],
        orders: [],
        marketData: [createEthMarketForViews()],
      },
    },
  );

  return { navigationDispatch };
};

const expectRoutedToPerpsHome = (navigationDispatch: jest.Mock) => {
  expect(navigationDispatch).toHaveBeenCalledWith(
    expect.objectContaining({
      type: 'REPLACE',
      payload: expect.objectContaining({
        name: Routes.PERPS.ROOT,
        params: expect.objectContaining({
          screen: Routes.PERPS.PERPS_HOME,
        }),
      }),
    }),
  );
};

describe('PerpsTutorialCarousel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    delete (Engine.context.PerpsController as MockablePerpsController)
      .setDefaultProvider;
    NavigationService.resetForTesting();
  });

  it('lets a first-time no-funds trader skip the tutorial', async () => {
    const markTutorialCompleted = Engine.context.PerpsController
      .markTutorialCompleted as jest.Mock;

    const { navigationDispatch } = setupFirstTimeTutorial();

    expect(
      await screen.findByText(strings('perps.tutorial.what_are_perps.title')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsTutorialSelectorsIDs.CONTINUE_BUTTON),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsDefaultExchangeSheetSelectorsIDs.CLOSE),
    ).toBeNull();

    fireEvent.press(screen.getByTestId(PerpsTutorialSelectorsIDs.SKIP_BUTTON));

    expect(markTutorialCompleted).toHaveBeenCalledTimes(1);
    expectRoutedToPerpsHome(navigationDispatch);
  });

  it('routes a first-time no-funds trader to Perps home after completing the tutorial', async () => {
    const markTutorialCompleted = Engine.context.PerpsController
      .markTutorialCompleted as jest.Mock;

    const { navigationDispatch } = setupFirstTimeTutorial(false);
    await goToLastScreen();

    await waitFor(() => {
      expect(
        screen.getByText(strings('perps.tutorial.lets_go')),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsTutorialSelectorsIDs.SKIP_BUTTON),
      ).not.toBeOnTheScreen();
    });
    expect(
      screen.queryByTestId(PerpsTutorialSelectorsIDs.SELECT_DEFAULT_EXCHANGE),
    ).toBeNull();

    fireEvent.press(
      screen.getByTestId(PerpsTutorialSelectorsIDs.CONTINUE_BUTTON),
    );

    await waitFor(() => {
      expect(markTutorialCompleted).toHaveBeenCalledTimes(1);
      expectRoutedToPerpsHome(navigationDispatch);
    });
  });

  it('offers the default exchange choice on the last step when Lighter is on', async () => {
    const markTutorialCompleted = Engine.context.PerpsController
      .markTutorialCompleted as jest.Mock;

    const { navigationDispatch } = setupFirstTimeTutorial();
    await goToLastScreen();

    await waitFor(() =>
      expect(
        screen.getByTestId(PerpsTutorialSelectorsIDs.SELECT_DEFAULT_EXCHANGE),
      ).toBeOnTheScreen(),
    );
    expect(
      screen.getByText(strings('perps.settings.not_now_default_hint')),
    ).toBeOnTheScreen();
    expect(screen.queryByText(strings('perps.tutorial.lets_go'))).toBeNull();

    fireEvent.press(screen.getByTestId(PerpsTutorialSelectorsIDs.NOT_NOW));

    await waitFor(() => {
      expect(markTutorialCompleted).toHaveBeenCalledTimes(1);
      expectRoutedToPerpsHome(navigationDispatch);
    });
  });

  it('saves the default exchange from the sheet and finishes the tutorial', async () => {
    const markTutorialCompleted = Engine.context.PerpsController
      .markTutorialCompleted as jest.Mock;
    const perpsController = Engine.context
      .PerpsController as MockablePerpsController;
    const setDefaultProvider = jest.fn().mockReturnValue({
      success: true,
      defaultProvider: 'lighter',
    });
    perpsController.setDefaultProvider = setDefaultProvider;

    const { navigationDispatch } = setupFirstTimeTutorial();
    await goToLastScreen();

    fireEvent.press(
      await screen.findByTestId(
        PerpsTutorialSelectorsIDs.SELECT_DEFAULT_EXCHANGE,
      ),
    );
    fireEvent.press(
      await screen.findByTestId(
        `${PerpsDefaultExchangeSheetSelectorsIDs.COLUMN}-lighter`,
      ),
    );
    expect(setDefaultProvider).not.toHaveBeenCalled();

    fireEvent.press(
      screen.getByTestId(PerpsDefaultExchangeSheetSelectorsIDs.SAVE),
    );

    expect(setDefaultProvider).toHaveBeenCalledWith('lighter');
    await waitFor(() => {
      expect(markTutorialCompleted).toHaveBeenCalledTimes(1);
      expectRoutedToPerpsHome(navigationDispatch);
    });
  });

  it('keeps the tutorial open on the sheet when the default exchange cannot be saved', async () => {
    const markTutorialCompleted = Engine.context.PerpsController
      .markTutorialCompleted as jest.Mock;
    const perpsController = Engine.context
      .PerpsController as MockablePerpsController;
    const setDefaultProvider = jest.fn().mockReturnValue({ success: false });
    perpsController.setDefaultProvider = setDefaultProvider;

    const { navigationDispatch } = setupFirstTimeTutorial();
    await goToLastScreen();

    fireEvent.press(
      await screen.findByTestId(
        PerpsTutorialSelectorsIDs.SELECT_DEFAULT_EXCHANGE,
      ),
    );
    fireEvent.press(
      await screen.findByTestId(
        `${PerpsDefaultExchangeSheetSelectorsIDs.COLUMN}-lighter`,
      ),
    );
    fireEvent.press(
      screen.getByTestId(PerpsDefaultExchangeSheetSelectorsIDs.SAVE),
    );

    expect(setDefaultProvider).toHaveBeenCalledWith('lighter');
    // Flush the async continue path so a wrongly finished tutorial would have
    // completed and routed before the negative assertions below.
    await act(async () => undefined);
    expect(markTutorialCompleted).not.toHaveBeenCalled();
    expect(navigationDispatch).not.toHaveBeenCalled();
    expect(
      screen.getByTestId(PerpsDefaultExchangeSheetSelectorsIDs.SHEET),
    ).toBeOnTheScreen();
  });
});
