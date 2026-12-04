import type { EnrolledCredential } from '@metamask/profile-sync-controller/sdk';
import { verifyOrEnroll } from '../../../util/identity/mfa/useMfa';
import { MfaFlowError } from '../../../util/identity/mfa/engine/errors';
import { verifyMoneyMfa } from './verifyMoneyMfa';

jest.mock('../../../util/identity/mfa/useMfa', () => ({
  verifyOrEnroll: jest.fn(),
}));

const mockVerifyOrEnroll = jest.mocked(verifyOrEnroll);

const credential = (type: string) =>
  ({ id: type, type, status: 'active' }) as unknown as EnrolledCredential;

const options: Parameters<typeof verifyMoneyMfa>[0] = {
  methods: ['passkey', 'totp'],
  maxSessionAgeMs: 0,
  reason: { operation: 'money.test' },
};
const result = { token: { accessToken: 'token' } } as never;

describe('verifyMoneyMfa', () => {
  beforeEach(() => {
    mockVerifyOrEnroll.mockReset();
  });

  it('opens the passkey directly, immediate-only, when the user also has another method', async () => {
    mockVerifyOrEnroll.mockResolvedValueOnce(result);

    const actual = await verifyMoneyMfa(options, [
      credential('passkey'),
      credential('totp'),
    ]);

    expect(actual).toBe(result);
    expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1);
    expect(mockVerifyOrEnroll).toHaveBeenCalledWith({
      ...options,
      verifyOnly: true,
      verifyWith: 'passkey',
      passkeyImmediateOnly: true,
    });
  });

  it('shows every method, with the full passkey sheet, when the automatic passkey attempt is cancelled', async () => {
    mockVerifyOrEnroll
      .mockRejectedValueOnce(new MfaFlowError('flow_cancelled'))
      .mockResolvedValueOnce(result);

    const actual = await verifyMoneyMfa(options, [
      credential('passkey'),
      credential('totp'),
    ]);

    expect(actual).toBe(result);
    expect(mockVerifyOrEnroll).toHaveBeenLastCalledWith({
      ...options,
      verifyOnly: true,
      verifyWith: ['passkey', 'totp'],
    });
    expect(mockVerifyOrEnroll.mock.calls[1][0]).not.toHaveProperty(
      'passkeyImmediateOnly',
    );
  });

  it('rethrows other passkey errors', async () => {
    const error = new MfaFlowError('server_error');
    mockVerifyOrEnroll.mockRejectedValueOnce(error);

    await expect(
      verifyMoneyMfa(options, [credential('passkey'), credential('totp')]),
    ).rejects.toBe(error);
    expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['only a passkey', [credential('passkey')]],
    ['no passkey', [credential('totp')]],
  ])('verifies with every method when the user has %s', async (_, creds) => {
    mockVerifyOrEnroll.mockResolvedValueOnce(result);

    await verifyMoneyMfa(options, creds);

    expect(mockVerifyOrEnroll).toHaveBeenCalledTimes(1);
    expect(mockVerifyOrEnroll).toHaveBeenCalledWith({
      ...options,
      verifyOnly: true,
      verifyWith: ['passkey', 'totp'],
    });
  });
});
