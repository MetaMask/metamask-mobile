import { openKalshiStepUp } from './openKalshiStepUp';
import { PredictNextRoutes } from './routes';

type StepUpNavigation = Parameters<typeof openKalshiStepUp>[0];

const navigationFor = (
  routes: { name: string; key: string }[],
  isFocused = true,
) => {
  const getState = jest.fn(() => ({ routes }));
  const reset = jest.fn();
  return {
    navigation: {
      getState,
      reset,
      isFocused: jest.fn(() => isFocused),
    } as unknown as StepUpNavigation,
    reset,
  };
};

describe('openKalshiStepUp', () => {
  it('keeps Home mounted and drops the refused operation', () => {
    const { navigation, reset } = navigationFor([
      { name: PredictNextRoutes.HOME, key: 'home' },
      { name: PredictNextRoutes.WITHDRAW, key: 'withdraw' },
    ]);

    expect(openKalshiStepUp(navigation)).toBe(true);

    expect(reset).toHaveBeenCalledWith({
      index: 1,
      routes: [
        { name: PredictNextRoutes.HOME, key: 'home' },
        { name: PredictNextRoutes.KALSHI_STEP_UP },
      ],
    });
  });

  it('does nothing once the screen that met the refusal lost focus', () => {
    // A refusal can land after the person left, and the reset would then
    // pull them into Predict from wherever they went.
    const { navigation, reset } = navigationFor(
      [
        { name: PredictNextRoutes.HOME, key: 'home' },
        { name: PredictNextRoutes.WITHDRAW, key: 'withdraw' },
      ],
      false,
    );

    expect(openKalshiStepUp(navigation)).toBe(false);
    expect(reset).not.toHaveBeenCalled();
  });

  it('does nothing once the step-up page is open', () => {
    const { navigation, reset } = navigationFor([
      { name: PredictNextRoutes.HOME, key: 'home' },
      { name: PredictNextRoutes.KALSHI_STEP_UP, key: 'step-up' },
    ]);

    expect(openKalshiStepUp(navigation)).toBe(false);
    expect(reset).not.toHaveBeenCalled();
  });

  it('does nothing once the person is inside the KYC flow', () => {
    const { navigation, reset } = navigationFor([
      { name: PredictNextRoutes.HOME, key: 'home' },
      { name: PredictNextRoutes.KALSHI_ONBOARDING, key: 'kyc' },
    ]);

    expect(openKalshiStepUp(navigation)).toBe(false);
    expect(reset).not.toHaveBeenCalled();
  });
});
