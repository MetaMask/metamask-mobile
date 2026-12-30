import Engine from '../../../../core/Engine';
import EngineService from '../../../../core/EngineService';
import Logger from '../../../../util/Logger';
import { flushKalshiState, refreshKalshiStep } from './kalshiFlow';

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../../../core/EngineService', () => ({
  __esModule: true,
  default: { flushState: jest.fn() },
}));

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: { VendorOnboardingController: { refreshStep: jest.fn() } },
  },
}));

const mockFlushState = EngineService.flushState as jest.Mock;
const refreshStep = Engine.context.VendorOnboardingController
  .refreshStep as jest.Mock;

describe('flushKalshiState', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('delivers pending controller state to Redux', () => {
    flushKalshiState();

    expect(mockFlushState).toHaveBeenCalledTimes(1);
  });

  it('logs a failed flush instead of throwing', () => {
    const failure = new Error('store not ready');
    mockFlushState.mockImplementationOnce(() => {
      throw failure;
    });

    expect(() => flushKalshiState()).not.toThrow();
    expect(Logger.error).toHaveBeenCalledWith(failure, {
      tags: { feature: 'kalshi-kyc' },
    });
  });
});

describe('refreshKalshiStep', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the step and hands it to the router', async () => {
    refreshStep.mockResolvedValue({ id: 'terms' });

    const step = await refreshKalshiStep();

    expect(step).toStrictEqual({ id: 'terms' });
    expect(refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' });
    expect(mockFlushState).toHaveBeenCalledTimes(1);
  });

  it('returns nothing and flushes nothing when the read fails', async () => {
    refreshStep.mockRejectedValue(new Error('kyc-api is down'));

    const step = await refreshKalshiStep();

    expect(step).toBeUndefined();
    expect(mockFlushState).not.toHaveBeenCalled();
  });
});
