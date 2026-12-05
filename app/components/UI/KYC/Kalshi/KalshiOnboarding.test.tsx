import {
  act,
  fireEvent,
  render as renderInStore,
  waitFor,
} from '@testing-library/react-native';
import { configureStore } from '@reduxjs/toolkit';
import React from 'react';
import { Provider } from 'react-redux';
import type { KycStep, KycStepStatus } from '@metamask/kyc-controller';
import Engine from '../../../../core/Engine';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import KalshiOnboarding from './KalshiOnboarding';
import { KalshiOnboardingTestIds } from './KalshiOnboarding.testIds';

const mockGoBack = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack }),
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: { VendorOnboardingController: { refreshStep: jest.fn() } },
  },
}));

/**
 * A page stand-in that names itself and leaves through whichever exit the
 * router handed it.
 *
 * @param name - The text the stand-in shows.
 * @returns The module `jest.mock` replaces the page with.
 */
function mockPage(name: string) {
  const { createElement } = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) =>
      createElement(
        Text,
        { onPress: props.onBack ?? props.onAction ?? props.onExit },
        props.mfaCompleted === undefined
          ? [name, props.status].filter(Boolean).join(':')
          : `${name}:${JSON.stringify(props.mfaCompleted)}`,
      ),
  };
}

jest.mock('./steps/MFAStep/MFAStep', () => mockPage('confirm'));
jest.mock('./steps/TermsStep/TermsStep', () => mockPage('terms'));
jest.mock('./steps/EmailLinkStep/EmailLinkStep', () => mockPage('email'));
jest.mock('./steps/PhoneLinkStep/PhoneLinkStep', () => mockPage('phone'));
jest.mock('./steps/SumSubStep/SumSubStep', () => mockPage('sumsub'));
jest.mock('./steps/WaitingStep/WaitingStep', () => mockPage('waiting'));
jest.mock('./steps/ErrorStep/ErrorStep', () => mockPage('error'));
jest.mock('../Views/Status/KycRejectedV2', () => {
  const { createElement } = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: { action: string; onAction: () => void }) =>
      createElement(Text, { onPress: props.onAction }, 'retry'),
  };
});
jest.mock('../Views/Status/IdentityVerifiedV2', () => mockPage('verified'));

const refreshStep = Engine.context.VendorOnboardingController
  .refreshStep as jest.Mock;

const render = (
  step?: KycStep,
  status: KycStepStatus = 'none',
  mfaCompleted = false,
) =>
  renderWithProvider(<KalshiOnboarding />, {
    state: {
      engine: {
        backgroundState: {
          VendorOnboardingController: {
            vendors: step ? { kalshi: { step, status, mfaCompleted } } : {},
          },
        },
      },
    },
  });

interface TestFlow {
  step: KycStep;
  status: KycStepStatus;
  mfaCompleted: boolean;
}

interface TestState {
  engine: {
    backgroundState: {
      // Must match the controller's state key, which is PascalCase.
      // eslint-disable-next-line @typescript-eslint/naming-convention
      VendorOnboardingController: { vendors: { kalshi: TestFlow } };
    };
  };
}

const SET_FLOW = 'test/setKalshiFlow';

const flowState = (flow: TestFlow): TestState => ({
  engine: {
    backgroundState: {
      VendorOnboardingController: { vendors: { kalshi: flow } },
    },
  },
});

const setFlow = (step: KycStep, status: KycStepStatus) => ({
  type: SET_FLOW,
  payload: { step, status, mfaCompleted: true } satisfies TestFlow,
});

/**
 * A store whose Kalshi flow a test can move with `setFlow`, as kyc-api would.
 *
 * @param flow - The flow the store starts with.
 * @returns A Redux store with only the state the page reads.
 */
function createFlowStore(flow: TestFlow) {
  return configureStore({
    reducer: (
      state: TestState | undefined,
      action: { type: string; payload?: TestFlow },
    ): TestState => {
      if (action.type === SET_FLOW && action.payload) {
        return flowState(action.payload);
      }
      return state ?? flowState(flow);
    },
  });
}

describe('KalshiOnboarding', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    refreshStep.mockResolvedValue('terms');
  });

  it('asks kyc-api for the step when it opens and waits on a loader', async () => {
    const screen = render();

    await waitFor(() =>
      expect(refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' }),
    );
    expect(
      screen.getByTestId(KalshiOnboardingTestIds.LOADER),
    ).toBeOnTheScreen();
  });

  it('keeps the saved step when kyc-api cannot be reached', async () => {
    refreshStep.mockRejectedValue(new Error('offline'));
    const screen = render('mfa');

    await waitFor(() => expect(refreshStep).toHaveBeenCalled());
    expect(screen.getByText('confirm:false')).toBeOnTheScreen();
  });

  it.each([
    ['mfa', 'none', 'confirm:false'],
    ['terms', 'none', 'terms'],
    ['kalshi_email_link', 'none', 'email'],
    ['kalshi_phone_link', 'none', 'phone'],
    ['sumsub', 'none', 'sumsub:none'],
    ['sumsub', 'retry', 'sumsub:retry'],
    ['decision', 'pending', 'waiting'],
    ['decision', 'rejected', 'retry'],
    ['decision', 'retry', 'retry'],
    ['decision', 'approved', 'verified'],
    ['error', 'none', 'error'],
  ] as const)('shows the %s step (%s) on the %s page', (step, status, page) => {
    const screen = render(step, status);

    expect(screen.getByText(page)).toBeOnTheScreen();
  });

  it('tells the confirm page that kyc-api already recorded MFA', () => {
    const screen = render('mfa', 'none', true);

    expect(screen.getByText('confirm:true')).toBeOnTheScreen();
  });

  it.each([
    ['terms', 'none', 'terms'],
    ['decision', 'approved', 'verified'],
    ['error', 'none', 'error'],
  ] as const)('leaves the flow from the %s (%s) page', (step, status, page) => {
    const screen = render(step, status);

    fireEvent.press(screen.getByText(page));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('reopens SumSub from the retry page', () => {
    const screen = render('decision', 'retry');

    fireEvent.press(screen.getByText('retry'));

    expect(screen.getByText('sumsub')).toBeOnTheScreen();
    expect(screen.queryByText('retry')).toBeNull();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('returns to the retry page when SumSub is closed', () => {
    const screen = render('decision', 'retry');
    fireEvent.press(screen.getByText('retry'));

    fireEvent.press(screen.getByText('sumsub'));

    expect(screen.getByText('retry')).toBeOnTheScreen();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('leaves the flow from the loader', () => {
    const screen = render();

    fireEvent.press(screen.getByTestId(KalshiOnboardingTestIds.BACK));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('shows the retry page again when the flow returns to retry after SumSub', () => {
    const store = createFlowStore({
      step: 'decision',
      status: 'retry',
      mfaCompleted: true,
    });
    const screen = renderInStore(
      <Provider store={store}>
        <KalshiOnboarding />
      </Provider>,
    );
    fireEvent.press(screen.getByText('retry'));
    expect(screen.getByText('sumsub')).toBeOnTheScreen();

    act(() => {
      store.dispatch(setFlow('sumsub', 'none'));
    });
    expect(screen.getByText('sumsub:none')).toBeOnTheScreen();

    act(() => {
      store.dispatch(setFlow('decision', 'retry'));
    });

    expect(screen.getByText('retry')).toBeOnTheScreen();
    expect(screen.queryByText('sumsub')).toBeNull();
  });
});
