import { act, renderHook } from '@testing-library/react-native';
import { KycApiError } from '@metamask/kyc-controller';
import Engine from '../../../../../core/Engine';
import EngineService from '../../../../../core/EngineService';
import { MfaFlowError } from '../../../../../util/identity/mfa/engine/errors';
import { useKalshiAction } from './useKalshiAction';

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

jest.mock('../../../../../core/EngineService', () => ({
  __esModule: true,
  default: { flushState: jest.fn() },
}));

jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: { VendorOnboardingController: { refreshStep: jest.fn() } },
  },
}));

const refreshStep = Engine.context.VendorOnboardingController
  .refreshStep as jest.Mock;

const mockFlushState = EngineService.flushState as jest.Mock;

const runFailing = async (error: unknown) => {
  const { result } = renderHook(() => useKalshiAction());
  await act(async () => {
    result.current.run(async () => {
      throw error;
    });
  });
  return result;
};

describe('useKalshiAction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    refreshStep.mockResolvedValue({ id: 'terms' });
  });

  it('is busy while the action runs', async () => {
    let finish: () => void = () => undefined;
    const { result } = renderHook(() => useKalshiAction());

    act(() => {
      result.current.run(
        async () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      );
    });
    expect(result.current.busy).toBe(true);

    await act(async () => {
      finish();
    });
    expect(result.current.busy).toBe(false);
    expect(result.current.error).toBeUndefined();
  });

  it('hands the saved step to the router before it stops being busy', async () => {
    const renders: string[] = [];
    const { result } = renderHook(() => {
      const action = useKalshiAction();
      renders.push(action.busy ? 'busy' : 'idle');
      return action;
    });
    mockFlushState.mockImplementation(() => {
      renders.push('flush');
    });

    await act(async () => {
      result.current.run(async () => undefined);
    });

    const flushedAt = renders.indexOf('flush');
    expect(flushedAt).toBeGreaterThan(0);
    expect(renders.slice(1, flushedAt)).not.toContain('idle');
    expect(renders.at(-1)).toBe('idle');
  });

  it('hands nothing to the router when the action fails', async () => {
    await runFailing(new Error('nope'));

    expect(mockFlushState).not.toHaveBeenCalled();
  });

  it('hands the refreshed step to the router when the step was stale', async () => {
    await runFailing(
      new KycApiError(412, 'Not waiting', 'session_not_in_email_verification'),
    );

    expect(mockFlushState).toHaveBeenCalledTimes(1);
  });

  it('shows the generic message for an unrecognized kyc-api code without its raw text', async () => {
    const result = await runFailing(
      new KycApiError(
        400,
        "Fetching 'https://kyc-api.example/sessions/abc/onboarding/email/verify-otp' failed with status '400': something_unexpected: invalid_request",
        'invalid_request',
      ),
    );

    expect(result.current.error).toBe('Something went wrong.');
  });

  it('shows what went wrong with the status and code', async () => {
    const result = await runFailing(
      Object.assign(new Error('Kalshi refused'), {
        status: 409,
        code: 'onboarding_conflict',
      }),
    );

    expect(result.current.error).toBe(
      'Kalshi refused · onboarding_conflict · 409',
    );
  });

  it('shows a plain message for something that is not an error', async () => {
    const result = await runFailing('nope');

    expect(result.current.error).toBe('Something went wrong.');
  });

  it('words a relay error code for the user', async () => {
    const result = await runFailing(
      new KycApiError(400, 'Bad code', 'otp_incorrect'),
    );

    expect(result.current.error).toMatchInlineSnapshot(
      `"That code is wrong or has expired. Check it, or tap Resend code to get a new one."`,
    );
  });

  it('stays quiet when the user cancels MFA', async () => {
    const result = await runFailing(new MfaFlowError('flow_cancelled'));

    expect(result.current.error).toBeUndefined();
    expect(result.current.busy).toBe(false);
  });

  it('asks kyc-api where the user is when the session is past the email code', async () => {
    const result = await runFailing(
      new KycApiError(412, 'Not waiting', 'session_not_in_email_verification'),
    );

    expect(refreshStep).toHaveBeenCalledWith({ vendor: 'kalshi' });
    expect(result.current.error).toBeUndefined();
  });

  it('clears the message when the user tries again', async () => {
    const result = await runFailing(new Error('first'));
    expect(result.current.error).toBe('first');

    await act(async () => {
      result.current.run(async () => undefined);
    });

    expect(result.current.error).toBeUndefined();
  });
});
