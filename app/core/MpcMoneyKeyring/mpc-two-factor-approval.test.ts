import {
  createMpcTwoFactorApproval,
  getMpcApprovalAudience,
} from './mpc-two-factor-approval';

const HASH = new Uint8Array(32).fill(0xab);
const HASH_HEX = `0x${'ab'.repeat(32)}`;

const expectedRequest = {
  requestHash: HASH_HEX,
  audiences: ['mpc-service.dev-api.cx.metamask.io'],
  requireVerification: true,
  includeIdentifiers: false,
  reason: { operation: 'money.mpcSign' },
};

describe('getMpcApprovalAudience', () => {
  it('uses the host of the configured MPC service', () => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      MM_MONEY_MPC_CLOUD_URL: 'https://mpc.example/v2',
    });

    jest.isolateModules(() => {
      const { getMpcApprovalAudience: getAudience } = jest.requireActual<
        typeof import('./mpc-two-factor-approval')
      >('./mpc-two-factor-approval');

      expect(getAudience()).toBe('mpc.example');
    });
  });

  it('defaults to the dev MPC service host', () => {
    expect(getMpcApprovalAudience()).toBe('mpc-service.dev-api.cx.metamask.io');
  });
});

describe('createMpcTwoFactorApproval', () => {
  it('verifies, then returns the approval bound to the signature hash', async () => {
    const calls: string[] = [];
    const verify = jest.fn(async () => {
      calls.push('verify');
    });
    const requestMfaApproval = jest.fn(async () => {
      calls.push('approval');
      return { approval: 'approval-token', expiresIn: 60 };
    });

    const approval = await createMpcTwoFactorApproval({
      requestMfaApproval,
      verify,
    })(HASH, 'sign');

    expect(approval).toBe('approval-token');
    expect(verify).toHaveBeenCalledWith('money.mpcSign', 0);
    expect(requestMfaApproval).toHaveBeenCalledWith(expectedRequest);
    expect(calls).toStrictEqual(['verify', 'approval']);
  });

  it.each([
    ['import-key-share', 'money.mpc.import-key-share'],
    ['sync-key-share', 'money.mpc.sync-key-share'],
    ['rotate-key-shares', 'money.mpc.rotate-key-shares'],
  ] as const)(
    'requests an approval for %s with verification reuse',
    async (operation, reason) => {
      const verify = jest.fn().mockResolvedValue(undefined);
      const requestMfaApproval = jest
        .fn()
        .mockResolvedValue({ approval: 'approval-token', expiresIn: 60 });
      const approve = createMpcTwoFactorApproval({
        requestMfaApproval,
        verify,
      });

      await approve(HASH, operation);

      expect(verify).toHaveBeenCalledWith(reason, 120_000);
      expect(requestMfaApproval).toHaveBeenCalledWith({
        ...expectedRequest,
        reason: { operation: reason },
      });
    },
  );

  it('verifies again for every signature', async () => {
    const verify = jest.fn().mockResolvedValue(undefined);
    const requestMfaApproval = jest
      .fn()
      .mockResolvedValue({ approval: 'approval-token', expiresIn: 60 });
    const approve = createMpcTwoFactorApproval({ requestMfaApproval, verify });

    await approve(HASH, 'sign');
    await approve(HASH, 'sign');

    expect(verify).toHaveBeenCalledTimes(2);
  });

  it('does not request an approval when verification fails', async () => {
    const verify = jest.fn().mockRejectedValue(new Error('flow_cancelled'));
    const requestMfaApproval = jest.fn();

    await expect(
      createMpcTwoFactorApproval({ requestMfaApproval, verify })(HASH, 'sign'),
    ).rejects.toThrow('flow_cancelled');
    expect(requestMfaApproval).not.toHaveBeenCalled();
  });
});
