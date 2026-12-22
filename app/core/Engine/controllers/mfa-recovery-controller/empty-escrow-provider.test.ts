import { EmptyEscrowProvider } from './empty-escrow-provider';
import { MfaRecoveryControllerError } from './errors';

const MUTATION = {
  id: 'm1',
  profileId: 'profile',
  operation: 'register',
  expectedVersion: 0,
  newVersion: 1,
  payloadHash: '0x00',
  audiences: [],
  requestHash: '0x00',
} as const;

describe('EmptyEscrowProvider', () => {
  it('has a stable id, empty audience, and empty wrap key', () => {
    const escrow = new EmptyEscrowProvider();

    expect(escrow.id).toBe('empty');
    expect(escrow.authAudience).toBe('');
    expect(escrow.wrapPublicKey).toEqual(new Uint8Array());
  });

  it('reports itself as unavailable', async () => {
    await expect(new EmptyEscrowProvider().isAvailable()).resolves.toBe(false);
  });

  it('does not verify any receipt', async () => {
    await expect(new EmptyEscrowProvider().verifyReceipt()).resolves.toBe(
      false,
    );
  });

  it.each([
    ['generateChallenge', ['token']],
    ['getIdentifiers', ['token']],
    ['getMutationReceipt', ['token', MUTATION]],
    ['getSecret', []],
    ['applyMutation', []],
  ] as const)('rejects %s with escrow_not_configured', async (method, args) => {
    const escrow = new EmptyEscrowProvider() as unknown as Record<
      string,
      (...params: unknown[]) => Promise<unknown>
    >;

    await expect(escrow[method](...args)).rejects.toThrow(
      new MfaRecoveryControllerError(
        'No recovery escrow is configured',
        'escrow_not_configured',
      ),
    );
  });
});
