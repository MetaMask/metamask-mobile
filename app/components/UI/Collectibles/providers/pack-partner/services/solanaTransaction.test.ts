import { address, getAddressEncoder } from '@solana/addresses';
import { getPackPartnerBlockhash } from './solanaTransaction';

const MEMO_PROGRAM = getAddressEncoder().encode(
  address('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'),
);

/** A serialized legacy or v0 transaction with an unsigned payer and short memo instructions. */
function wireWithMemo(
  memo: string | string[],
  version: 'legacy' | 0 = 'legacy',
): string {
  const memos = Array.isArray(memo) ? memo : [memo];
  return Buffer.concat([
    Buffer.from([1]), // One signature slot.
    Buffer.alloc(64),
    ...(version === 0 ? [Buffer.from([0x80])] : []),
    Buffer.from([1, 0, 1, 2]), // One writable signer, one readonly program, two accounts.
    Buffer.alloc(32), // Payer.
    Buffer.from(MEMO_PROGRAM),
    Buffer.alloc(32), // Recent blockhash (base58-encoded as 32 ones).
    Buffer.from([memos.length]),
    ...memos.flatMap((text) => [
      Buffer.from([1, 0, Buffer.byteLength(text)]), // Program index, zero accounts, data length.
      Buffer.from(text),
    ]),
    ...(version === 0 ? [Buffer.from([0])] : []), // No address table lookups.
  ]).toString('base64');
}

describe('Pack Partner transaction memo binding', () => {
  it.each(['legacy', 0] as const)(
    'reads the blockhash of a %s message with the expected memo',
    (version) => {
      const transaction = wireWithMemo('pack-1', version);

      const blockhash = getPackPartnerBlockhash(transaction, 'pack-1');

      expect(blockhash).toBe('11111111111111111111111111111111');
    },
  );

  it.each([
    ['a mismatched memo', wireWithMemo('different')],
    ['a second memo', wireWithMemo(['pack-1', 'pack-1'])],
    ['no memo', wireWithMemo([])],
    ['malformed wire bytes', 'AA=='],
  ])('rejects %s', (_reason, transaction) => {
    expect(() => getPackPartnerBlockhash(transaction, 'pack-1')).toThrow(
      'INVALID_RESPONSE',
    );
  });
});
