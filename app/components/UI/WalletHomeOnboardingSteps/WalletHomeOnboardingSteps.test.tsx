import React from 'react';
import type { ViewStyle } from 'react-native';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import WalletHomeOnboardingSteps from './WalletHomeOnboardingSteps';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { backgroundState } from '../../../util/test/initial-root-state';
import { WalletHomeOnboardingStepsSelectors } from './WalletHomeOnboardingSteps.testIds';
import {
  __mockRiveTriggerInput,
  __resetRiveMocks,
} from '../../../__mocks__/rive-app-react-native';
import {
  WALLET_HOME_ONBOARDING_CHECKLIST_COMPLETE_TRANSITION_MS,
  WALLET_HOME_ONBOARDING_CHECKLIST_RIVE_MAIN_TRIGGER,
  WALLET_HOME_ONBOARDING_CHECKLIST_RIVE_OUTRO_TRIGGER,
  WALLET_HOME_ONBOARDING_CHECKLIST_STEP_FULL_TRANSITION_MS,
  WALLET_HOME_ONBOARDING_POST_NAV_RESUME_HOLD_MS,
} from './walletHomeOnboardingChecklistRive';
import { walletHomeOnboardingProgressRatioForStep } from './walletHomeOnboardingStepsModel';
import { markPushNotificationOsPromptRequested } from '../../../actions/onboarding';
import { strings } from '../../../../locales/i18n';
import { animateWalletHomeOnboardingProgressRatio } from './walletHomeOnboardingProgressAnimation';
import { GLASS_SURFACE_SHEEN_TEST_ID } from '../../../component-library/components-temp/BoxGlass';
import {
  cancelWalletHomeOnboardingFundFlow,
  setWalletHomeOnboardingFundFlowOrderAccepted,
  startWalletHomeOnboardingFundFlow,
} from './walletHomeOnboardingFundFlow';

let mockIsGlass = false;
jest.mock('../../hooks/useIsGlassSurfaceEnabled', () => ({
  useIsGlassSurfaceEnabled: () => mockIsGlass,
}));
jest.mock('../../../component-library/hooks/useLiquidGlass', () => {
  const actual = jest.requireActual(
    '../../../component-library/hooks/useLiquidGlass',
  );
  return {
    ...actual,
    useLiquidGlass: () => ({
      ...actual.useLiquidGlass(),
      isGlassEnabled: mockIsGlass,
    }),
  };
});

jest.mock('./walletHomeOnboardingProgressAnimation', () => {
  const actual = jest.requireActual('./walletHomeOnboardingProgressAnimation');
  return {
    ...actual,
    animateWalletHomeOnboardingProgressRatio: jest.fn(
      actual.animateWalletHomeOnboardingProgressRatio,
    ),
  };
});

const mockUseIsFocused = jest.fn(() => true);
const animateProgressRatioSpy =
  animateWalletHomeOnboardingProgressRatio as jest.MockedFunction<
    typeof animateWalletHomeOnboardingProgressRatio
  >;

function progressAnimationCalls(target: number) {
  return animateProgressRatioSpy.mock.calls.filter(
    ([, toValue]) => toValue === target,
  );
}

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useIsFocused: () => mockUseIsFocused(),
  };
});

async function flushWalletHomeStepTransition() {
  await act(async () => {
    jest.advanceTimersByTime(
      WALLET_HOME_ONBOARDING_CHECKLIST_STEP_FULL_TRANSITION_MS + 100,
    );
  });
}

describe('WalletHomeOnboardingSteps', () => {
  beforeEach(() => {
    jest.useFakeTimers({ legacyFakeTimers: false });
    __resetRiveMocks();
    mockUseIsFocused.mockReturnValue(true);
    cancelWalletHomeOnboardingFundFlow();
    animateProgressRatioSpy.mockClear();
    animateProgressRatioSpy.mockImplementation(
      jest.requireActual('./walletHomeOnboardingProgressAnimation')
        .animateWalletHomeOnboardingProgressRatio,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const baseOnboarding = {
    walletHomeOnboardingStepsEligible: true,
    walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 0 },
  };

  const primaryTestId = `steps-root-${WalletHomeOnboardingStepsSelectors.PRIMARY_BUTTON}`;

  const renderSteps = (onboardingOverrides?: {
    walletHomeOnboardingSteps?: {
      suppressedReason: null;
      stepIndex: number;
    };
    pushNotificationOsPromptRequested?: boolean;
  }) =>
    renderWithProvider(<WalletHomeOnboardingSteps testID="steps-root" />, {
      state: {
        onboarding: {
          ...baseOnboarding,
          ...onboardingOverrides,
        },
        engine: {
          backgroundState,
        },
      },
    });

  const renderAtStep = ({
    stepIndex = 0,
    onReceivePress,
    isAwaitingBalance = false,
  }: {
    stepIndex?: number;
    onReceivePress?: () => void;
    isAwaitingBalance?: boolean;
  } = {}) =>
    renderWithProvider(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onReceivePress={onReceivePress}
        isAwaitingBalance={isAwaitingBalance}
      />,
      {
        state: {
          onboarding: {
            ...baseOnboarding,
            walletHomeOnboardingSteps: { suppressedReason: null, stepIndex },
          },
          engine: { backgroundState },
        },
      },
    );

  it('does not render Skip on the fund step', () => {
    const { queryByTestId } = renderSteps();

    expect(
      queryByTestId(WalletHomeOnboardingStepsSelectors.SKIP_BUTTON),
    ).toBeNull();
  });

  it('invokes onFundPrimaryPress and advances after returning from buy flow', async () => {
    const onFundPrimaryPress = jest.fn();
    const state = {
      onboarding: {
        ...baseOnboarding,
      },
      engine: { backgroundState },
    };
    const { getByTestId, store, rerender } = renderWithProvider(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onFundPrimaryPress={onFundPrimaryPress}
        canAdvanceFundStepAfterBalance={false}
      />,
      { state },
    );

    startWalletHomeOnboardingFundFlow();
    fireEvent.press(getByTestId(primaryTestId));
    expect(onFundPrimaryPress).toHaveBeenCalledTimes(1);
    expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
      expect.objectContaining({ stepIndex: 0 }),
    );

    mockUseIsFocused.mockReturnValue(false);
    rerender(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onFundPrimaryPress={onFundPrimaryPress}
        canAdvanceFundStepAfterBalance={false}
      />,
    );
    mockUseIsFocused.mockReturnValue(true);
    setWalletHomeOnboardingFundFlowOrderAccepted(true);
    rerender(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onFundPrimaryPress={onFundPrimaryPress}
        canAdvanceFundStepAfterBalance={false}
      />,
    );

    await act(async () => {
      jest.advanceTimersByTime(
        WALLET_HOME_ONBOARDING_POST_NAV_RESUME_HOLD_MS + 100,
      );
    });

    await flushWalletHomeStepTransition();

    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 1 }),
      );
      expect(getByTestId('steps-root-hero-trade')).toBeOnTheScreen();
      expect(getByTestId(primaryTestId)).not.toBeDisabled();
    });
  });

  it('retains completed Fund return through a balance-loading rerender', async () => {
    const onFundPrimaryPress = jest.fn();
    const state = {
      onboarding: {
        ...baseOnboarding,
      },
      engine: { backgroundState },
    };
    const { getByTestId, store, rerender } = renderWithProvider(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onFundPrimaryPress={onFundPrimaryPress}
        isAwaitingBalance={false}
      />,
      { state },
    );

    startWalletHomeOnboardingFundFlow();
    fireEvent.press(getByTestId(primaryTestId));

    mockUseIsFocused.mockReturnValue(false);
    rerender(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onFundPrimaryPress={onFundPrimaryPress}
        isAwaitingBalance={false}
      />,
    );
    mockUseIsFocused.mockReturnValue(true);
    setWalletHomeOnboardingFundFlowOrderAccepted(true);
    rerender(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onFundPrimaryPress={onFundPrimaryPress}
        isAwaitingBalance={false}
      />,
    );

    rerender(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onFundPrimaryPress={onFundPrimaryPress}
        isAwaitingBalance
      />,
    );

    await act(async () => {
      jest.advanceTimersByTime(
        WALLET_HOME_ONBOARDING_POST_NAV_RESUME_HOLD_MS + 100,
      );
    });

    await flushWalletHomeStepTransition();

    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 1 }),
      );
    });
  });

  it('does not advance the fund step before the buy flow returns', async () => {
    const onFundPrimaryPress = jest.fn();
    const state = {
      onboarding: { ...baseOnboarding },
      engine: { backgroundState },
    };
    const { getByTestId, store } = renderWithProvider(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onFundPrimaryPress={onFundPrimaryPress}
        canAdvanceFundStepAfterBalance={false}
      />,
      { state },
    );

    fireEvent.press(getByTestId(primaryTestId));

    await act(async () => {
      jest.advanceTimersByTime(WALLET_HOME_ONBOARDING_POST_NAV_RESUME_HOLD_MS);
    });

    expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
      expect.objectContaining({ stepIndex: 0 }),
    );
  });

  it('keeps the fund step active when the buy flow returns without completion', async () => {
    const onFundPrimaryPress = jest.fn();
    const state = {
      onboarding: { ...baseOnboarding },
      engine: { backgroundState },
    };
    const { getByTestId, store, rerender } = renderWithProvider(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onFundPrimaryPress={onFundPrimaryPress}
      />,
      { state },
    );

    fireEvent.press(getByTestId(primaryTestId));

    mockUseIsFocused.mockReturnValue(false);
    rerender(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onFundPrimaryPress={onFundPrimaryPress}
      />,
    );
    mockUseIsFocused.mockReturnValue(true);
    rerender(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onFundPrimaryPress={onFundPrimaryPress}
      />,
    );

    await act(async () => {
      jest.advanceTimersByTime(WALLET_HOME_ONBOARDING_POST_NAV_RESUME_HOLD_MS);
    });

    expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
      expect.objectContaining({ stepIndex: 0 }),
    );
    expect(getByTestId(primaryTestId)).not.toBeDisabled();
  });

  it('advances from fund when balance gate becomes true without deferred on-ramp navigation', async () => {
    const state = {
      onboarding: { ...baseOnboarding },
      engine: { backgroundState },
    };
    const { store, rerender } = renderWithProvider(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        canAdvanceFundStepAfterBalance={false}
      />,
      { state },
    );

    rerender(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        canAdvanceFundStepAfterBalance
      />,
    );

    await act(async () => {
      jest.advanceTimersByTime(
        WALLET_HOME_ONBOARDING_POST_NAV_RESUME_HOLD_MS + 100,
      );
    });

    await flushWalletHomeStepTransition();

    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 1 }),
      );
    });
  });

  it('advances from fund step when primary is pressed', async () => {
    const { getByTestId, store } = renderSteps();

    fireEvent.press(getByTestId(primaryTestId));
    expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
      expect.objectContaining({ stepIndex: 0 }),
    );

    await flushWalletHomeStepTransition();

    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 1 }),
      );
    });
  });

  describe('Skip on glass', () => {
    afterEach(() => {
      mockIsGlass = false;
    });

    it('keeps the opaque Skip button by default', () => {
      const { queryByTestId } = renderSteps({
        walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 1 },
      });

      expect(queryByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).toBeNull();
    });

    it('draws Skip on glass when the home surfaces are glass', () => {
      mockIsGlass = true;
      const { getByTestId } = renderSteps({
        walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 1 },
      });

      expect(getByTestId(GLASS_SURFACE_SHEEN_TEST_ID)).toBeOnTheScreen();
      expect(
        getByTestId(WalletHomeOnboardingStepsSelectors.SKIP_BUTTON),
      ).toBeOnTheScreen();
    });
  });

  it('advances from trade step when Skip is pressed', async () => {
    const { getByTestId, store } = renderSteps({
      walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 1 },
    });

    fireEvent.press(
      getByTestId(WalletHomeOnboardingStepsSelectors.SKIP_BUTTON),
    );

    await flushWalletHomeStepTransition();

    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 2 }),
      );
    });
  });

  it('advances from trade step when primary is pressed', async () => {
    const { getByTestId, store } = renderSteps({
      walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 1 },
    });

    fireEvent.press(getByTestId(primaryTestId));

    await flushWalletHomeStepTransition();

    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 2 }),
      );
    });
  });

  it('invokes trade primary commit when Primary is pressed on trade step', async () => {
    const onTradePrimaryPress = jest.fn();
    const { getByTestId, store, rerender } = renderWithProvider(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onTradePrimaryPress={onTradePrimaryPress}
      />,
      {
        state: {
          onboarding: {
            ...baseOnboarding,
            walletHomeOnboardingSteps: {
              suppressedReason: null,
              stepIndex: 1,
            },
          },
          engine: { backgroundState },
        },
      },
    );

    fireEvent.press(
      getByTestId(
        `steps-root-${WalletHomeOnboardingStepsSelectors.PRIMARY_BUTTON}`,
      ),
    );

    expect(onTradePrimaryPress).toHaveBeenCalledTimes(1);
    expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
      expect.objectContaining({ stepIndex: 1 }),
    );

    mockUseIsFocused.mockReturnValue(false);
    rerender(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onTradePrimaryPress={onTradePrimaryPress}
      />,
    );
    mockUseIsFocused.mockReturnValue(true);
    rerender(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onTradePrimaryPress={onTradePrimaryPress}
      />,
    );

    await act(async () => {
      jest.advanceTimersByTime(60);
    });

    // Nitro binds the state machine via the `stateMachineName` prop, so
    // triggerInput only receives the trigger name.
    expect(__mockRiveTriggerInput).toHaveBeenCalledWith(
      WALLET_HOME_ONBOARDING_CHECKLIST_RIVE_MAIN_TRIGGER,
    );

    await act(async () => {
      jest.advanceTimersByTime(
        WALLET_HOME_ONBOARDING_POST_NAV_RESUME_HOLD_MS +
          WALLET_HOME_ONBOARDING_CHECKLIST_STEP_FULL_TRANSITION_MS +
          100,
      );
    });

    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 2 }),
      );
    });
  });

  it('completes notifications step after return when primary navigates away', async () => {
    const onNotificationsPrimaryPress = jest.fn();
    const { getByTestId, store, rerender } = renderWithProvider(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onNotificationsPrimaryPress={onNotificationsPrimaryPress}
      />,
      {
        state: {
          onboarding: {
            ...baseOnboarding,
            walletHomeOnboardingSteps: {
              suppressedReason: null,
              stepIndex: 2,
            },
          },
          engine: { backgroundState },
        },
      },
    );

    fireEvent.press(
      getByTestId(
        `steps-root-${WalletHomeOnboardingStepsSelectors.PRIMARY_BUTTON}`,
      ),
    );

    expect(onNotificationsPrimaryPress).toHaveBeenCalledTimes(1);
    expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
      expect.objectContaining({ suppressedReason: null, stepIndex: 2 }),
    );

    mockUseIsFocused.mockReturnValue(false);
    rerender(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onNotificationsPrimaryPress={onNotificationsPrimaryPress}
      />,
    );
    mockUseIsFocused.mockReturnValue(true);
    rerender(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onNotificationsPrimaryPress={onNotificationsPrimaryPress}
      />,
    );

    await act(async () => {
      jest.advanceTimersByTime(
        WALLET_HOME_ONBOARDING_POST_NAV_RESUME_HOLD_MS +
          WALLET_HOME_ONBOARDING_CHECKLIST_COMPLETE_TRANSITION_MS +
          100,
      );
    });

    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ suppressedReason: 'flow_completed' }),
      );
    });
  });

  it('does not invoke trade primary commit when Skip is pressed on trade step', async () => {
    const onTradePrimaryPress = jest.fn();
    const { getByTestId, store } = renderWithProvider(
      <WalletHomeOnboardingSteps
        testID="steps-root"
        onTradePrimaryPress={onTradePrimaryPress}
      />,
      {
        state: {
          onboarding: {
            ...baseOnboarding,
            walletHomeOnboardingSteps: {
              suppressedReason: null,
              stepIndex: 1,
            },
          },
          engine: { backgroundState },
        },
      },
    );

    fireEvent.press(
      getByTestId(WalletHomeOnboardingStepsSelectors.SKIP_BUTTON),
    );

    expect(onTradePrimaryPress).not.toHaveBeenCalled();

    await flushWalletHomeStepTransition();

    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 2 }),
      );
    });
  });

  it('completes flow when primary is pressed on last step', async () => {
    const { getByTestId, store } = renderSteps({
      walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 2 },
    });

    fireEvent.press(getByTestId(primaryTestId));

    await act(async () => {
      jest.advanceTimersByTime(
        WALLET_HOME_ONBOARDING_CHECKLIST_COMPLETE_TRANSITION_MS + 100,
      );
    });

    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ suppressedReason: 'flow_completed' }),
      );
    });
  });

  it('completes flow when Skip is pressed on last step', async () => {
    const { getByTestId, store } = renderSteps({
      walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 2 },
    });

    fireEvent.press(
      getByTestId(WalletHomeOnboardingStepsSelectors.SKIP_BUTTON),
    );

    await act(async () => {
      jest.advanceTimersByTime(
        WALLET_HOME_ONBOARDING_CHECKLIST_COMPLETE_TRANSITION_MS + 100,
      );
    });

    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ suppressedReason: 'flow_completed' }),
      );
    });
  });

  it('clamps persisted stepIndex when it is out of range', () => {
    const { store } = renderSteps({
      walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 99 },
    });

    expect(
      store.getState().onboarding.walletHomeOnboardingSteps?.stepIndex,
    ).toBe(2);
  });

  it('shows first-step shell without a loading indicator when isAwaitingBalance', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <WalletHomeOnboardingSteps testID="steps-root" isAwaitingBalance />,
      {
        state: {
          onboarding: {
            ...baseOnboarding,
            walletHomeOnboardingSteps: {
              suppressedReason: null,
              stepIndex: 2,
            },
          },
          engine: { backgroundState },
        },
      },
    );

    expect(getByTestId('steps-root-hero-fund')).toBeOnTheScreen();
    expect(
      queryByTestId('steps-root-hero-awaiting-balance'),
    ).not.toBeOnTheScreen();
    expect(getByTestId(primaryTestId)).toBeDisabled();
  });

  it('renders fund hero and progress for step 0', () => {
    const { getByTestId } = renderSteps();

    expect(getByTestId('steps-root-hero-fund')).toBeOnTheScreen();
    expect(
      getByTestId(WalletHomeOnboardingStepsSelectors.PROGRESS_LABEL),
    ).toBeOnTheScreen();
  });

  it('fires checklist Rive outro before advancing from fund step', async () => {
    const { getByTestId, store } = renderSteps();

    fireEvent.press(getByTestId(primaryTestId));

    expect(__mockRiveTriggerInput).toHaveBeenCalledWith(
      WALLET_HOME_ONBOARDING_CHECKLIST_RIVE_OUTRO_TRIGGER,
    );
    expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
      expect.objectContaining({ stepIndex: 0 }),
    );

    await flushWalletHomeStepTransition();

    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 1 }),
      );
    });
  });

  it('renders trade hero for step 1', () => {
    const { getByTestId } = renderSteps({
      walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 1 },
    });
    expect(getByTestId('steps-root-hero-trade')).toBeOnTheScreen();
  });

  it('renders notifications hero for step 2', () => {
    const { getByTestId } = renderSteps({
      walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 2 },
    });
    expect(getByTestId('steps-root-hero-notifications')).toBeOnTheScreen();
  });

  it('treats missing stepIndex in persisted state as 0', async () => {
    const { getByTestId, store } = renderWithProvider(
      <WalletHomeOnboardingSteps testID="steps-root" />,
      {
        state: {
          onboarding: {
            ...baseOnboarding,
            walletHomeOnboardingSteps: {
              suppressedReason: null,
            } as { suppressedReason: null; stepIndex?: number },
          },
          engine: { backgroundState },
        },
      },
    );

    fireEvent.press(
      getByTestId(
        `steps-root-${WalletHomeOnboardingStepsSelectors.PRIMARY_BUTTON}`,
      ),
    );
    await flushWalletHomeStepTransition();
    await waitFor(() => {
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 1 }),
      );
    });
  });

  describe('onboarding checklist progress bar', () => {
    const progressTestId = WalletHomeOnboardingStepsSelectors.PROGRESS_LABEL;
    const firstSegmentTestId = `${progressTestId}-segment-0`;

    const renderWithOnboardingState = (onboardingOverrides?: {
      walletHomeOnboardingSteps?: {
        suppressedReason: null;
        stepIndex: number;
      };
    }) =>
      renderWithProvider(<WalletHomeOnboardingSteps testID="steps-root" />, {
        state: {
          onboarding: {
            ...baseOnboarding,
            ...onboardingOverrides,
          },
          engine: { backgroundState },
        },
      });

    it('renders the continuous progress bar with checklist title and step counter', () => {
      const { getByTestId, getByText, queryByTestId } =
        renderWithOnboardingState();

      expect(getByTestId(progressTestId)).toBeOnTheScreen();
      expect(queryByTestId(firstSegmentTestId)).toBeNull();
      expect(
        getByText(strings('wallet.home_onboarding_steps.get_started_title')),
      ).toBeOnTheScreen();
      expect(getByText('1/3')).toBeOnTheScreen();
    });

    it('animates continuous progress to 100% on last-step complete', () => {
      const { getByTestId } = renderWithOnboardingState({
        walletHomeOnboardingSteps: {
          suppressedReason: null,
          stepIndex: 2,
        },
      });

      animateProgressRatioSpy.mockClear();
      fireEvent.press(getByTestId(primaryTestId));

      expect(progressAnimationCalls(1).length).toBeGreaterThan(0);
    });

    it('animates continuous progress on step change', async () => {
      const { getByTestId, store } = renderWithOnboardingState({
        walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 0 },
      });

      animateProgressRatioSpy.mockClear();
      fireEvent.press(getByTestId(primaryTestId));

      await flushWalletHomeStepTransition();

      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 1 }),
      );
      expect(
        progressAnimationCalls(walletHomeOnboardingProgressRatioForStep(1, 3))
          .length,
      ).toBeGreaterThan(0);
    });

    it('spreads progress over two steps when the notifications step is dropped', async () => {
      const { getByTestId, getByText, store } = renderSteps({
        pushNotificationOsPromptRequested: true,
      });

      expect(getByText('1/2')).toBeOnTheScreen();

      animateProgressRatioSpy.mockClear();
      fireEvent.press(getByTestId(primaryTestId));

      await flushWalletHomeStepTransition();

      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 1 }),
      );
      expect(
        progressAnimationCalls(walletHomeOnboardingProgressRatioForStep(1, 2))
          .length,
      ).toBeGreaterThan(0);
    });
  });

  describe('notifications step visibility (TMCU-924)', () => {
    it('shows the notifications step when the OS push request has not happened', () => {
      const { getByTestId, getByText } = renderSteps({
        walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 2 },
      });

      expect(getByTestId('steps-root-hero-notifications')).toBeOnTheScreen();
      expect(getByText('3/3')).toBeOnTheScreen();
    });

    it('drops the notifications step once the OS push request has happened', () => {
      const { getByTestId, queryByTestId, getByText } = renderSteps({
        walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 1 },
        pushNotificationOsPromptRequested: true,
      });

      expect(getByTestId('steps-root-hero-trade')).toBeOnTheScreen();
      expect(queryByTestId('steps-root-hero-notifications')).toBeNull();
      expect(getByText('2/2')).toBeOnTheScreen();
    });

    it('completes the flow from the trade step when the notifications step is dropped', async () => {
      const { getByTestId, store } = renderSteps({
        walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 1 },
        pushNotificationOsPromptRequested: true,
      });

      fireEvent.press(
        getByTestId(WalletHomeOnboardingStepsSelectors.SKIP_BUTTON),
      );
      await flushWalletHomeStepTransition();

      await waitFor(() => {
        expect(
          store.getState().onboarding.walletHomeOnboardingSteps
            ?.suppressedReason,
        ).toBe('flow_completed');
      });
    });

    it('completes the flow instead of stepping backwards when the notifications step is dropped after the user reached it', async () => {
      const { store } = renderSteps({
        walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 2 },
        pushNotificationOsPromptRequested: true,
      });

      await waitFor(() => {
        expect(
          store.getState().onboarding.walletHomeOnboardingSteps
            ?.suppressedReason,
        ).toBe('flow_completed');
      });
      expect(
        store.getState().onboarding.walletHomeOnboardingSteps?.stepIndex,
      ).toBe(2);
    });

    it('completes the flow without painting the previous step when the OS push request lands mid-flow', async () => {
      const { getByTestId, queryByTestId, store } = renderSteps({
        walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 2 },
      });

      expect(getByTestId('steps-root-hero-notifications')).toBeOnTheScreen();

      await act(async () => {
        store.dispatch(markPushNotificationOsPromptRequested());
      });

      // No frame of the trade step (and no live trade CTA) while the flow winds down.
      expect(queryByTestId('steps-root-hero-trade')).toBeNull();
      expect(queryByTestId('steps-root-hero-notifications')).toBeNull();
      await waitFor(() => {
        expect(
          store.getState().onboarding.walletHomeOnboardingSteps
            ?.suppressedReason,
        ).toBe('flow_completed');
      });
    });

    it('keeps the step counter within the visible steps when the flag flips mid-flow', async () => {
      const { getByText, queryByText, store } = renderSteps({
        walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 1 },
      });

      expect(getByText('2/3')).toBeOnTheScreen();

      await act(async () => {
        store.dispatch(markPushNotificationOsPromptRequested());
      });

      expect(getByText('2/2')).toBeOnTheScreen();
      expect(queryByText('2/3')).toBeNull();
    });

    it('drops the notifications step when MetaMask notifications are enabled even without an OS prompt request', () => {
      const { getByTestId, queryByTestId, getByText } = renderWithProvider(
        <WalletHomeOnboardingSteps testID="steps-root" />,
        {
          state: {
            onboarding: {
              ...baseOnboarding,
              walletHomeOnboardingSteps: {
                suppressedReason: null,
                stepIndex: 1,
              },
              pushNotificationOsPromptRequested: false,
            },
            engine: {
              backgroundState: {
                ...backgroundState,
                NotificationServicesController: {
                  ...backgroundState.NotificationServicesController,
                  isNotificationServicesEnabled: true,
                },
              },
            },
          },
        },
      );

      expect(getByTestId('steps-root-hero-trade')).toBeOnTheScreen();
      expect(queryByTestId('steps-root-hero-notifications')).toBeNull();
      expect(getByText('2/2')).toBeOnTheScreen();
    });

    it('clamps an out-of-range persisted step while the notifications step is still shown', async () => {
      const { getByTestId, store } = renderSteps({
        walletHomeOnboardingSteps: { suppressedReason: null, stepIndex: 7 },
      });

      expect(getByTestId('steps-root-hero-notifications')).toBeOnTheScreen();

      await waitFor(() => {
        expect(
          store.getState().onboarding.walletHomeOnboardingSteps?.stepIndex,
        ).toBe(2);
      });
      expect(
        store.getState().onboarding.walletHomeOnboardingSteps?.suppressedReason,
      ).toBeNull();
    });
  });

  describe('fund step Receive button', () => {
    const receiveTestId = WalletHomeOnboardingStepsSelectors.RECEIVE_BUTTON;

    it('shows Receive next to Add funds on the fund step', () => {
      const { getByTestId, getByText, queryByTestId } = renderAtStep({
        onReceivePress: jest.fn(),
      });

      expect(getByTestId(receiveTestId)).toBeOnTheScreen();
      expect(
        getByText(strings('asset_overview.receive_button')),
      ).toBeOnTheScreen();
      expect(getByTestId(primaryTestId)).toBeOnTheScreen();
      expect(
        queryByTestId(WalletHomeOnboardingStepsSelectors.SKIP_BUTTON),
      ).toBeNull();
    });

    it('calls onReceivePress without advancing or deferring the fund step', async () => {
      const onReceivePress = jest.fn();
      const { getByTestId, store } = renderAtStep({ onReceivePress });

      fireEvent.press(getByTestId(receiveTestId));
      await flushWalletHomeStepTransition();

      expect(onReceivePress).toHaveBeenCalledTimes(1);
      expect(__mockRiveTriggerInput).not.toHaveBeenCalledWith(
        WALLET_HOME_ONBOARDING_CHECKLIST_RIVE_OUTRO_TRIGGER,
      );
      expect(store.getState().onboarding.walletHomeOnboardingSteps).toEqual(
        expect.objectContaining({ stepIndex: 0 }),
      );
      expect(getByTestId(primaryTestId)).not.toBeDisabled();
    });

    it('keeps Receive visible but disabled while the balance shell is loading', () => {
      const { getByTestId } = renderAtStep({
        onReceivePress: jest.fn(),
        isAwaitingBalance: true,
      });

      expect(getByTestId(receiveTestId)).toBeDisabled();
      expect(getByTestId(primaryTestId)).toBeDisabled();
    });

    it('falls back to the single Add funds button when no receive handler is provided', () => {
      const { getByTestId, queryByTestId } = renderAtStep();

      expect(queryByTestId(receiveTestId)).toBeNull();
      expect(getByTestId(primaryTestId)).toBeOnTheScreen();
    });

    it('keeps Skip on the trade step', () => {
      const { getByTestId, queryByTestId } = renderAtStep({
        stepIndex: 1,
        onReceivePress: jest.fn(),
      });

      expect(
        getByTestId(WalletHomeOnboardingStepsSelectors.SKIP_BUTTON),
      ).toBeOnTheScreen();
      expect(queryByTestId(receiveTestId)).toBeNull();
    });
  });

  describe('two-button row equal width slots', () => {
    const secondarySlotId = `steps-root-${WalletHomeOnboardingStepsSelectors.SECONDARY_BUTTON_SLOT}`;
    const primarySlotId = `steps-root-${WalletHomeOnboardingStepsSelectors.PRIMARY_BUTTON_SLOT}`;

    afterEach(() => {
      mockIsGlass = false;
    });

    describe.each([
      ['plain', false],
      ['glass', true],
    ])('in %s rendering', (_label, isGlass) => {
      beforeEach(() => {
        mockIsGlass = isGlass;
      });

      it.each([
        [
          'fund step (Receive + Add funds)',
          0,
          jest.fn(),
          WalletHomeOnboardingStepsSelectors.RECEIVE_BUTTON,
        ],
        [
          'trade step (Skip + primary)',
          1,
          undefined,
          WalletHomeOnboardingStepsSelectors.SKIP_BUTTON,
        ],
        [
          'notifications step (Skip + primary)',
          2,
          undefined,
          WalletHomeOnboardingStepsSelectors.SKIP_BUTTON,
        ],
      ])(
        'wraps both buttons in equal flex-1 min-w-0 slots on the %s',
        (_step, stepIndex, onReceivePress, secondaryTestId) => {
          const { getByTestId } = renderAtStep({ stepIndex, onReceivePress });

          const secondarySlot = getByTestId(secondarySlotId);
          const primarySlot = getByTestId(primarySlotId);

          const equalSlotStyle: ViewStyle = {
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: '0%',
            minWidth: 0,
          };
          expect(secondarySlot).toHaveStyle(equalSlotStyle);
          expect(primarySlot).toHaveStyle(equalSlotStyle);
          expect(
            within(secondarySlot).getByTestId(secondaryTestId),
          ).toBeOnTheScreen();
          expect(
            within(primarySlot).getByTestId(primaryTestId),
          ).toBeOnTheScreen();
        },
      );
    });
  });
});
