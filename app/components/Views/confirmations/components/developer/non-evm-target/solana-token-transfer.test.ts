import { base58 } from 'ethers/lib/utils';
import { buildSolanaTokenSelfTransfer } from './solana-token-transfer';

const BLOCKHASH_MOCK = 'EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N';
const MINT_MOCK = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const OWNER_MOCK = 'GThUX1Atko4tqhN2NaiTazWSeFWMuiUvfFnyJyUghFMJ';

// Signature count, empty signature and message header.
const KEYS_OFFSET = 1 + 64 + 4;

describe('buildSolanaTokenSelfTransfer', () => {
  it('builds a transfer checked to the associated token account', async () => {
    const bytes = Buffer.from(
      await buildSolanaTokenSelfTransfer({
        amount: 1234567,
        blockhash: BLOCKHASH_MOCK,
        decimals: 6,
        mint: MINT_MOCK,
        owner: OWNER_MOCK,
      }),
      'base64',
    );

    const keys = [0, 1, 2, 3, 4].map((index) =>
      base58.encode(
        bytes.subarray(
          KEYS_OFFSET + index * 32,
          KEYS_OFFSET + (index + 1) * 32,
        ),
      ),
    );

    expect(bytes[0]).toBe(1);
    expect(keys).toStrictEqual([
      OWNER_MOCK,
      '6u6tm3d9Vf4QUDdbtMaV21qsmPHorJebdyDT6ZJ9h5JY',
      MINT_MOCK,
      'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      BLOCKHASH_MOCK,
    ]);
    expect([...bytes.subarray(-10)]).toStrictEqual([
      12, 0x87, 0xd6, 0x12, 0, 0, 0, 0, 0, 6,
    ]);
  });
});
