import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import {
  getActiveMfaFlow,
  startMfaFlow,
  subscribeToActiveMfaFlow,
  waitForMfaFlowSuccess,
} from './activeFlow';
import type { MfaControllerAdapter, MfaFlowOptions, MfaReason } from './types';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const buildOptions = (operation: MfaReason['operation']): MfaFlowOptions => {
  const controller: MfaControllerAdapter = {
    refreshEnrolledCredentials: jest.fn(async () => []),
    beginCredentialEnrollment: jest.fn(async () => ({
      type: 'email_otp' as const,
      flowId: 'flow',
      expiresAt: 0,
    })),
    completeCredentialEnrollment: jest.fn(async () => []),
    beginCredentialVerification: jest.fn(async () => ({
      type: 'email_otp' as const,
      flowId: 'flow',
      expiresAt: 0,
    })),
    completeCredentialVerification: jest.fn(),
    getVerificationToken: jest.fn(async () => null),
    clearVerificationSession: jest.fn(),
  };
  return {
    request: { kind: 'verifyOrEnroll', methods: ['email_otp'] },
    reason: { operation },
    platform: 'mobile',
    controller,
  };
};

describe('startMfaFlow', () => {
  afterEach(async () => {
    getActiveMfaFlow()?.dispatch({ type: 'cancel' });
    await flush();
  });

  it('exposes the running flow and notifies subscribers', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeToActiveMfaFlow(listener);

    startMfaFlow(buildOptions('vba.activate')).catch(() => undefined);
    await flush();

    expect(getActiveMfaFlow()?.reason.operation).toBe('vba.activate');
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });

  it('joins the pending flow for the same operation', async () => {
    const first = startMfaFlow(buildOptions('vba.activate'));
    const second = startMfaFlow(buildOptions('vba.activate'));

    expect(second).toBe(first);
    first.catch(() => undefined);
  });

  it('rejects a flow for another operation while one is pending', async () => {
    startMfaFlow(buildOptions('vba.activate')).catch(() => undefined);

    await expect(
      startMfaFlow(buildOptions('settings.addEmail')).catch(getMfaErrorCode),
    ).resolves.toBe('flow_in_progress');
  });

  it('rejects a different request for the same operation', async () => {
    startMfaFlow(buildOptions('vba.activate')).catch(() => undefined);

    await expect(
      startMfaFlow({
        ...buildOptions('vba.activate'),
        request: {
          kind: 'verifyOrEnroll',
          methods: ['email_otp'],
          verifyWith: 'email_otp',
        },
      }).catch(getMfaErrorCode),
    ).resolves.toBe('flow_in_progress');
  });

  it('clears the active flow once it settles', async () => {
    startMfaFlow(buildOptions('vba.activate')).catch(() => undefined);
    await flush();

    getActiveMfaFlow()?.dispatch({ type: 'cancel' });
    await flush();

    expect(getActiveMfaFlow()).toBeUndefined();
  });
});

describe('waitForMfaFlowSuccess', () => {
  const verifiedOptions = (operation: MfaReason['operation']) => {
    const options = buildOptions(operation);
    options.controller.refreshEnrolledCredentials = jest.fn(async () => [
      {
        id: 'email_otp',
        type: 'email_otp' as const,
        status: 'active' as const,
        email: 'a@b.co',
        verified: true,
      },
    ]);
    options.controller.getVerificationToken = jest.fn(async () => ({
      accessToken: 'token',
      expiresIn: 900,
      obtainedAt: Date.now(),
      claims: {
        sub: 'profile',
        amr: ['email_otp'],
        exp: Date.now() / 1000 + 900,
      },
    }));
    return options;
  };

  afterEach(async () => {
    getActiveMfaFlow()?.dispatch({ type: 'cancel' });
    await flush();
  });

  it('resolves when a flow for the operation succeeds', async () => {
    const waiter = waitForMfaFlowSuccess('money.mpcSign');

    await startMfaFlow(verifiedOptions('money.mpcSign'));

    await expect(waiter.promise).resolves.toBeUndefined();
    waiter.stop();
  });

  it('ignores the flow already running when waiting starts', async () => {
    const pending = startMfaFlow(buildOptions('money.mpcSign'));
    pending.catch(() => undefined);
    await flush();
    const waiter = waitForMfaFlowSuccess('money.mpcSign');

    getActiveMfaFlow()?.dispatch({ type: 'cancel' });
    await flush();
    await startMfaFlow(verifiedOptions('money.mpcSign'));

    await expect(waiter.promise).resolves.toBeUndefined();
    waiter.stop();
  });

  it('does not resolve on the success of the flow already running', async () => {
    const running = startMfaFlow(verifiedOptions('money.mpcSign'));
    const waiter = waitForMfaFlowSuccess('money.mpcSign');

    await running;
    const outcome = await Promise.race([
      waiter.promise.then(
        () => 'resolved',
        () => 'stopped',
      ),
      flush().then(() => 'pending'),
    ]);

    expect(outcome).toBe('pending');
    waiter.stop();
  });

  it('ignores flows for other operations', async () => {
    const waiter = waitForMfaFlowSuccess('money.mpcSign');

    await startMfaFlow(verifiedOptions('vba.activate'));
    const outcome = await Promise.race([
      waiter.promise.then(
        () => 'resolved',
        () => 'stopped',
      ),
      flush().then(() => 'pending'),
    ]);

    expect(outcome).toBe('pending');
    waiter.stop();
  });

  it('does not resolve when the flow is cancelled', async () => {
    const waiter = waitForMfaFlowSuccess('vba.activate');

    startMfaFlow(buildOptions('vba.activate')).catch(() => undefined);
    await flush();
    getActiveMfaFlow()?.dispatch({ type: 'cancel' });
    const outcome = await Promise.race([
      waiter.promise.then(
        () => 'resolved',
        () => 'stopped',
      ),
      flush().then(() => 'pending'),
    ]);

    expect(outcome).toBe('pending');
    waiter.stop();
  });

  it('rejects when stopped', async () => {
    const waiter = waitForMfaFlowSuccess('money.mpcSign');

    waiter.stop();

    await expect(waiter.promise).rejects.toThrow(
      'Stopped waiting for MFA verification',
    );
  });

  it('stops listening once it resolves', async () => {
    const waiter = waitForMfaFlowSuccess('money.mpcSign');
    await startMfaFlow(verifiedOptions('money.mpcSign'));
    await waiter.promise;

    waiter.stop();

    await expect(waiter.promise).resolves.toBeUndefined();
  });
});
