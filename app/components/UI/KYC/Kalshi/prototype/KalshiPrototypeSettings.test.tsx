// PROTOTYPE-DO-NOT-MERGE
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import KalshiPrototypeSettings from './KalshiPrototypeSettings';
import { KalshiPrototypeDevSectionSelectorsIDs } from './KalshiPrototypeDevSection.testIds';
import { PROTOTYPE_ERROR_SCENARIO_IDS } from './prototypeErrorScenarios';
import {
  activateKalshiPrototypeErrorScenario,
  activateKalshiPrototypeScenario,
  getKalshiPrototypeRuntime,
  resetKalshiPrototype,
} from './prototypeRuntime';

// The screen only reads the navigation type for its navigate calls; the
// navigation itself is not under test here.
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

// The runtime reaches the Engine only through the injection's boundary swap;
// the test mocks it so the unit stays light.
jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      KycController: {
        state: {},
        fetchSessionDisclaimers: jest.fn(),
      },
    },
  },
}));

const devGlobal = globalThis as { __DEV__?: boolean };
const originalDev = devGlobal.__DEV__;

describe('KalshiPrototypeSettings', () => {
  beforeEach(() => {
    devGlobal.__DEV__ = true;
    resetKalshiPrototype();
  });

  afterAll(() => {
    devGlobal.__DEV__ = originalDev;
    resetKalshiPrototype();
  });

  it('offers every scenario, including the status-card ones', () => {
    const { getByTestId } = render(<KalshiPrototypeSettings />);

    expect(
      getByTestId(
        `${KalshiPrototypeDevSectionSelectorsIDs.SCENARIO_OPTION}-newUserHasMfa`,
      ),
    ).toBeOnTheScreen();
    expect(
      getByTestId(
        `${KalshiPrototypeDevSectionSelectorsIDs.SCENARIO_OPTION}-leftPartWay`,
      ),
    ).toBeOnTheScreen();
    expect(
      getByTestId(
        `${KalshiPrototypeDevSectionSelectorsIDs.SCENARIO_OPTION}-stepUpRequired`,
      ),
    ).toBeOnTheScreen();
    expect(
      getByTestId(
        `${KalshiPrototypeDevSectionSelectorsIDs.SCENARIO_OPTION}-verifying`,
      ),
    ).toBeOnTheScreen();
    expect(
      getByTestId(
        `${KalshiPrototypeDevSectionSelectorsIDs.SCENARIO_OPTION}-cantVerify`,
      ),
    ).toBeOnTheScreen();
    expect(
      getByTestId(
        `${KalshiPrototypeDevSectionSelectorsIDs.SCENARIO_OPTION}-verified`,
      ),
    ).toBeOnTheScreen();
  });

  it('hides the resolve control while no review is pending', () => {
    const { queryByTestId } = render(<KalshiPrototypeSettings />);

    expect(
      queryByTestId(KalshiPrototypeDevSectionSelectorsIDs.RESOLVE_VERIFIED),
    ).toBeNull();
    expect(
      queryByTestId(KalshiPrototypeDevSectionSelectorsIDs.RESOLVE_CANT_VERIFY),
    ).toBeNull();
  });

  it('resolves a pending review on the verified control', () => {
    activateKalshiPrototypeScenario('verifying');
    const { getByTestId } = render(<KalshiPrototypeSettings />);

    fireEvent.press(
      getByTestId(KalshiPrototypeDevSectionSelectorsIDs.RESOLVE_VERIFIED),
    );
    expect(getKalshiPrototypeRuntime().script?.vendor.status).toBe('approved');
  });

  it('resolves a pending review on the can-not-verify control', () => {
    activateKalshiPrototypeScenario('verifying');
    const { getByTestId } = render(<KalshiPrototypeSettings />);

    fireEvent.press(
      getByTestId(KalshiPrototypeDevSectionSelectorsIDs.RESOLVE_CANT_VERIFY),
    );
    expect(getKalshiPrototypeRuntime().script?.vendor.status).toBe('rejected');
  });

  it('lists every error entry, and picking one sets it', () => {
    const { getByTestId } = render(<KalshiPrototypeSettings />);

    PROTOTYPE_ERROR_SCENARIO_IDS.forEach((row) =>
      expect(
        getByTestId(
          `${KalshiPrototypeDevSectionSelectorsIDs.ERROR_SCENARIO_OPTION}-${row}`,
        ),
      ).toBeOnTheScreen(),
    );

    fireEvent.press(
      getByTestId(
        `${KalshiPrototypeDevSectionSelectorsIDs.ERROR_SCENARIO_OPTION}-05`,
      ),
    );
    expect(getKalshiPrototypeRuntime().errorScenario).toBe('05');
  });

  it('clears the error row', () => {
    activateKalshiPrototypeErrorScenario('04');
    const { getByTestId } = render(<KalshiPrototypeSettings />);

    fireEvent.press(
      getByTestId(KalshiPrototypeDevSectionSelectorsIDs.CLEAR_ERROR_SCENARIO),
    );
    expect(getKalshiPrototypeRuntime().errorScenario).toBeNull();
  });
});
