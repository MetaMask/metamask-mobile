import { readSignatureStatus, readBlockhashValidity } from './solanaSignature';

describe('Solana signature reconciliation', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    [null, 'unknown'],
    [{ confirmationStatus: 'processed', err: null }, 'unknown'],
    [{ confirmationStatus: 'confirmed', err: null }, 'confirmed'],
    [{ confirmationStatus: 'confirmed', err: {} }, 'unknown'],
    [{ confirmationStatus: 'finalized', err: {} }, 'failed'],
  ] as const)(
    'interprets a devnet history entry %j as %s',
    async (entry, expected) => {
      const request = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(
          new Response(JSON.stringify({ result: { value: [entry] } })),
        );

      await expect(readSignatureStatus('devnet', 'signature')).resolves.toBe(
        expected,
      );
      expect(request).toHaveBeenCalledWith(
        'https://api.devnet.solana.com',
        expect.objectContaining({
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getSignatureStatuses',
            params: [['signature'], { searchTransactionHistory: true }],
          }),
        }),
      );
    },
  );

  it('keeps a mainnet transaction pending when its RPC is unavailable', async () => {
    const request = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new Error('offline'));
    await expect(readSignatureStatus('mainnet', 'signature')).resolves.toBe(
      'unknown',
    );
    expect(request).toHaveBeenCalledWith(
      'https://api.mainnet-beta.solana.com',
      expect.anything(),
    );
  });
});

describe('Solana blockhash validity', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([true, false])(
    'returns a checked blockhash validity of %p',
    async (valid) => {
      const request = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(
          new Response(JSON.stringify({ result: { value: valid } })),
        );

      const result = await readBlockhashValidity('devnet', 'blockhash');

      expect(result).toBe(valid);
      expect(request).toHaveBeenCalledWith(
        'https://api.devnet.solana.com',
        expect.objectContaining({
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'isBlockhashValid',
            params: ['blockhash', { commitment: 'processed' }],
          }),
        }),
      );
    },
  );

  it('leaves validity unknown on an RPC error', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));

    const result = await readBlockhashValidity('mainnet', 'blockhash');

    expect(result).toBeUndefined();
  });
});
