import { base58 } from 'ethers/lib/utils';
import { buildSolanaTokenSelfTransfer } from './solana-token-transfer';

const BLOCKHASH_MOCK = 'EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N';
const MINT_MOCK = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const OWNER_MOCK = 'GThUX1Atko4tqhN2NaiTazWSeFWMuiUvfFnyJyUghFMJ';
const TOKEN_ACCOUNT_MOCK = '6u6tm3d9Vf4QUDdbtMaV21qsmPHorJebdyDT6ZJ9h5JY';
const SPL_PROGRAM_ADDRESS = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

const KEY_LENGTH = 32;
const SIGNATURE_LENGTH = 64;
// Signature count, signature and message header.
const ACCOUNT_KEYS_OFFSET = 1 + SIGNATURE_LENGTH + 4;

function getKey(bytes: Buffer, index: number): string {
  const start = ACCOUNT_KEYS_OFFSET + index * KEY_LENGTH;
  return base58.encode(bytes.subarray(start, start + KEY_LENGTH));
}

describe('buildSolanaTokenSelfTransfer', () => {
  async function build() {
    const transaction = await buildSolanaTokenSelfTransfer({
      amount: 1234567,
      blockhash: BLOCKHASH_MOCK,
      decimals: 6,
      mint: MINT_MOCK,
      owner: OWNER_MOCK,
    });

    return Buffer.from(transaction, 'base64');
  }

  it('includes one empty signature', async () => {
    const bytes = await build();

    expect(bytes[0]).toBe(1);
    expect([...bytes.subarray(1, 1 + SIGNATURE_LENGTH)]).toStrictEqual(
      new Array(SIGNATURE_LENGTH).fill(0),
    );
  });

  it('uses the owner, associated token account, mint and token program as accounts', async () => {
    const bytes = await build();

    expect([0, 1, 2, 3].map((index) => getKey(bytes, index))).toStrictEqual([
      OWNER_MOCK,
      TOKEN_ACCOUNT_MOCK,
      MINT_MOCK,
      SPL_PROGRAM_ADDRESS,
    ]);
  });

  it('includes the blockhash after the accounts', async () => {
    const bytes = await build();

    expect(getKey(bytes, 4)).toBe(BLOCKHASH_MOCK);
  });

  it('ends with a transfer checked instruction for the amount and decimals', async () => {
    const bytes = await build();

    expect([...bytes.subarray(-10)]).toStrictEqual([
      12, 0x87, 0xd6, 0x12, 0, 0, 0, 0, 0, 6,
    ]);
  });
});
