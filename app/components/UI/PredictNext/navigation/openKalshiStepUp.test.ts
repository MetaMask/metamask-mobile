import { openKalshiStepUp } from './openKalshiStepUp';
import { PredictNextRoutes } from './routes';

type StepUpNavigation = Parameters<typeof openKalshiStepUp>[0];

const navigationFor = (routes: { name: string; key: string }[]) => {
  const getState = jest.fn(() => ({ routes }));
  const reset = jest.fn();
  return {
    navigation: { getState, reset } as unknown as StepUpNavigation,
    reset,
  };
};

describe('openKalshiStepUp', () => {
  it('keeps Home mounted and drops the refused operation', () => {
    const { navigation, reset } = navigationFor([
      { name: PredictNextRoutes.HOME, key: 'home' },
      { name: PredictNextRoutes.WITHDRAW, key: 'withdraw' },
    ]);

    openKalshiStepUp(navigation);

    expect(reset).toHaveBeenCalledWith({
      index: 1,
      routes: [
        { name: PredictNextRoutes.HOME, key: 'home' },
        { name: PredictNextRoutes.KALSHI_STEP_UP },
      ],
    });
  });

  it('does nothing once the step-up page is open', () => {
    const { navigation, reset } = navigationFor([
      { name: PredictNextRoutes.HOME, key: 'home' },
      { name: PredictNextRoutes.KALSHI_STEP_UP, key: 'step-up' },
    ]);

    openKalshiStepUp(navigation);

    expect(reset).not.toHaveBeenCalled();
  });

  it('does nothing once the person is inside the KYC flow', () => {
    const { navigation, reset } = navigationFor([
      { name: PredictNextRoutes.HOME, key: 'home' },
      { name: PredictNextRoutes.KALSHI_ONBOARDING, key: 'kyc' },
    ]);

    openKalshiStepUp(navigation);

    expect(reset).not.toHaveBeenCalled();
  });
});
