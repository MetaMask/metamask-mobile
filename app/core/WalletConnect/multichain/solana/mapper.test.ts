import type { CaipAccountId, CaipChainId } from '@metamask/utils';
import { base58 } from 'ethers/lib/utils';
import {
  decodeSolanaTransactionSigners,
  mapSignAndSendTransactionRequest,
  mapSignAndSendTransactionResponse,
  mapSignMessageRequest,
  mapSignMessageResponse,
  mapSignTransactionRequest,
  mapSignTransactionResponse,
} from './mapper';

const SOLANA_MAINNET = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' as CaipChainId;
const SOLANA_DEVNET = 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1' as CaipChainId;

const KEY_1 = '9C6hybhQ6Aycep9jaUnP6uL9ZYvDjUp1aSkFWPUFJtpj';
const KEY_2 = 'FgcwodK7aTtn3DgvqwPuSseKgTPcMpGmK6zdf7Ri9KXm';
const EPHEMERAL_KEY = 'CJkp6DzFiiwzpCNvpzchjoSnayb1xe5XAJTFLEperHwD';
// Real serialized Solana transactions generated with @solana/web3.js
const LEGACY_SINGLE_UNSIGNED_B64 =
  'AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAEDebVWLo/mVPlAeLES6KmLp5AfhTrmlb7X4OORC60ElmSn/Pfc7VUx1aw4XMe9oaTrfQDWJIp/j72Nu933OiHSoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAgIAAQwCAAAA6AMAAAAAAAA=';

// Legacy multi-signer [KEY_1 (feePayer, unsigned), KEY_2 (signed)]
const LEGACY_MULTI_K2_SIGNED_B64 =
  'AgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAtrjaMuanGk2AqHL8Pwzb91jwqMHjxpAaZRapZH7nHVjon7+ITtQ3hhEqYjrq+jeyiYj9V7ow5nvruU3vU6p0AAgABBHm1Vi6P5lT5QHixEuipi6eQH4U65pW+1+DjkQutBJZk2inpWwLgD/oVZFd1+x0roiKhlDOV7qBrlOLAV7e+adCn/Pfc7VUx1aw4XMe9oaTrfQDWJIp/j72Nu933OiHSoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAwIBAgwCAAAA9AEAAAAAAAA=';

// Legacy multi-signer [KEY_1 (signed), KEY_2 (signed)]
const LEGACY_MULTI_FULLY_SIGNED_B64 =
  'AqjE/qdMc0OlZzZFwBgmEv/lHEyUjV0ektppryRAurBcUGM44yNlPRI5/1qNDkl2CGx5lAZ2TX2OrQCm1DXfWAotrjaMuanGk2AqHL8Pwzb91jwqMHjxpAaZRapZH7nHVjon7+ITtQ3hhEqYjrq+jeyiYj9V7ow5nvruU3vU6p0AAgABBHm1Vi6P5lT5QHixEuipi6eQH4U65pW+1+DjkQutBJZk2inpWwLgD/oVZFd1+x0roiKhlDOV7qBrlOLAV7e+adCn/Pfc7VUx1aw4XMe9oaTrfQDWJIp/j72Nu933OiHSoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAwIBAgwCAAAA9AEAAAAAAAA=';

const V0_SINGLE_UNSIGNED_B64 =
  'AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAQABA3m1Vi6P5lT5QHixEuipi6eQH4U65pW+1+DjkQutBJZkp/z33O1VMdWsOFzHvaGk630A1iSKf4+9jbvd9zoh0qAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQICAAEMAgAAANAHAAAAAAAAAA==';

const V0_SINGLE_SIGNED_B64 =
  'AY5CN45HeWDGw2WADLOF+Q6zGrqqGZ0+frIHbwrQUJFdSAS2ZDBeAqi9vRTfKfHdc/H0TrCIemMx+85N679LTAmAAQABA3m1Vi6P5lT5QHixEuipi6eQH4U65pW+1+DjkQutBJZkp/z33O1VMdWsOFzHvaGk630A1iSKf4+9jbvd9zoh0qAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQICAAEMAgAAANAHAAAAAAAAAA==';

const V0_MULTI_UNSIGNED_B64 =
  'AgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAIAAQR5tVYuj+ZU+UB4sRLoqYunkB+FOuaVvtfg45ELrQSWZNop6VsC4A/6FWRXdfsdK6IioZQzle6ga5TiwFe3vmnQp/z33O1VMdWsOFzHvaGk630A1iSKf4+9jbvd9zoh0qAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQMCAQIMAgAAALgLAAAAAAAAAA==';

// Versioned v0 multi-signer [KEY_1 (signed), KEY_2 (unsigned)]
const V0_MULTI_K1_SIGNED_B64 =
  'AkQy3jTfytBcP8/b2qGzzh0UWgyK7EUrDi0oYi1m8YMce2IgsOsVnvmmkEIGyhTRqpMB6eZoN4DCT5o0AIbFKw4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAIAAQR5tVYuj+ZU+UB4sRLoqYunkB+FOuaVvtfg45ELrQSWZNop6VsC4A/6FWRXdfsdK6IioZQzle6ga5TiwFe3vmnQp/z33O1VMdWsOFzHvaGk630A1iSKf4+9jbvd9zoh0qAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQMCAQIMAgAAALgLAAAAAAAAAA==';

// Legacy multi-signer [KEY_1 (feePayer, unsigned), KEY_2 (unsigned)]
const LEGACY_MULTI_UNSIGNED_B64 =
  'AgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgABBHm1Vi6P5lT5QHixEuipi6eQH4U65pW+1+DjkQutBJZk2inpWwLgD/oVZFd1+x0roiKhlDOV7qBrlOLAV7e+adAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAwIBAgwCAAAA6AMAAAAAAAA=';

// Legacy multi-signer [KEY_1 (feePayer, unsigned), EPHEMERAL_KEY (unsigned)]
const LEGACY_K1_WITH_EPHEMERAL_UNSIGNED_B64 =
  'AgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgABBHm1Vi6P5lT5QHixEuipi6eQH4U65pW+1+DjkQutBJZkp/z33O1VMdWsOFzHvaGk630A1iSKf4+9jbvd9zoh0qAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAwIBAgwCAAAA6AMAAAAAAAA=';

// Legacy multi-signer [dapp fee payer (signed), KEY_1 (unsigned)]
const LEGACY_FEE_PAYER_SIGNED_K1_B64 =
  'Arw4+TtVcVb6heXTsptUEkWCJhYzunexp4NmcJDwcn6MaoWSpqCo1Tig3EBXQyQuqA8ecHBF0y+PToXR9rBuPgMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgABBO1JKMYo0cLG6ukDOJBZlWEpWSc6XGP5NjbBRhSshzfRebVWLo/mVPlAeLES6KmLp5AfhTrmlb7X4OORC60ElmQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAwIBAgwCAAAA6AMAAAAAAAA=';

// Legacy multi-signer [dapp fee payer (signed), KEY_1 (unsigned), KEY_2 (unsigned)]
const LEGACY_FEE_PAYER_SIGNED_K1_K2_B64 =
  'A5gFXEkpFmg1tQzHDyM40mDFvhnzLQDKyJI7thuGxVKWQg9fMiVus+XczyGmVl/AsUGpgc+UPmTUQvztGgi//QEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMAAQXtSSjGKNHCxurpAziQWZVhKVknOlxj+TY2wUYUrIc30Xm1Vi6P5lT5QHixEuipi6eQH4U65pW+1+DjkQutBJZk2inpWwLgD/oVZFd1+x0roiKhlDOV7qBrlOLAV7e+adAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACBAIBAwwCAAAA6AMAAAAAAAAEAgIDDAIAAADoAwAAAAAAAA==';

const LEGACY_MULTI_K2_SIG_HEX =
  '2dae368cb9a9c693602a1cbf0fc336fdd63c2a3078f1a4069945aa591fb9c7563a27efe213b50de1844a988ebabe8deca2623f55ee8c399efaee537bd4ea9d00';
const V0_SINGLE_K1_SIG_HEX =
  '8e42378e477960c6c365800cb385f90eb31abaaa199d3e7eb2076f0ad050915d4804b664305e02a8bdbd14df29f1dd73f1f44eb0887a6331fbce4debbf4b4c09';

function buildMinimalTx({
  numSignatures = 1,
  versionByte,
  numRequiredSignatures = numSignatures,
  numReadonlySigned = 0,
  numReadonlyUnsigned = 0,
  staticAccountCount,
  signerAddresses,
}: {
  numSignatures?: number;
  versionByte?: number;
  numRequiredSignatures?: number;
  numReadonlySigned?: number;
  numReadonlyUnsigned?: number;
  staticAccountCount?: number;
  signerAddresses?: string[];
}): string {
  const sigCountBytes = [numSignatures];
  const sigBytes = new Uint8Array(numSignatures * 64);
  const versionPrefix = versionByte !== undefined ? [versionByte] : [];
  const header = [
    numRequiredSignatures,
    numReadonlySigned,
    numReadonlyUnsigned,
  ];
  const totalAccounts = staticAccountCount ?? numRequiredSignatures;
  const countBytes =
    totalAccounts < 128
      ? [totalAccounts]
      : [(totalAccounts & 0x7f) | 0x80, totalAccounts >> 7];
  const accountsBuf = new Uint8Array(totalAccounts * 32);
  (signerAddresses ?? []).forEach((addr, idx) => {
    accountsBuf.set(base58.decode(addr), idx * 32);
  });
  const blockhash = new Uint8Array(32);
  const full = Uint8Array.from([
    ...sigCountBytes,
    ...sigBytes,
    ...versionPrefix,
    ...header,
    ...countBytes,
    ...accountsBuf,
    ...blockhash,
    0,
  ]);
  return Buffer.from(full).toString('base64');
}

describe('multichain/solana - mapper', () => {
  describe('decodeSolanaTransactionSigners', () => {
    it('decodes required signers from a legacy single-signer transaction', () => {
      const signers = decodeSolanaTransactionSigners(
        LEGACY_SINGLE_UNSIGNED_B64,
      );

      expect(signers).toHaveLength(1);
      expect(signers[0].address).toBe(KEY_1);
      expect(signers[0].hasSignature).toBe(false);
    });

    it('decodes required signers and signature slots from a legacy multi-signer transaction', () => {
      const signers = decodeSolanaTransactionSigners(
        LEGACY_MULTI_K2_SIGNED_B64,
      );

      expect(signers).toHaveLength(2);
      expect(signers[0].address).toBe(KEY_1);
      expect(signers[0].hasSignature).toBe(false);
      expect(signers[1].address).toBe(KEY_2);
      expect(signers[1].hasSignature).toBe(true);
      expect(Buffer.from(signers[1].signature).toString('hex')).toBe(
        LEGACY_MULTI_K2_SIG_HEX,
      );
    });

    it('decodes required signers and signatures from versioned v0 transactions', () => {
      const unsignedV0 = decodeSolanaTransactionSigners(V0_SINGLE_UNSIGNED_B64);
      expect(unsignedV0).toHaveLength(1);
      expect(unsignedV0[0].address).toBe(KEY_1);
      expect(unsignedV0[0].hasSignature).toBe(false);

      const signedV0 = decodeSolanaTransactionSigners(V0_SINGLE_SIGNED_B64);
      expect(signedV0).toHaveLength(1);
      expect(signedV0[0].address).toBe(KEY_1);
      expect(signedV0[0].hasSignature).toBe(true);
      expect(Buffer.from(signedV0[0].signature).toString('hex')).toBe(
        V0_SINGLE_K1_SIG_HEX,
      );

      const multiV0 = decodeSolanaTransactionSigners(V0_MULTI_K1_SIGNED_B64);
      expect(multiV0.map((s) => [s.address, s.hasSignature])).toStrictEqual([
        [KEY_1, true],
        [KEY_2, false],
      ]);
    });

    it('decodes compact-u16 static account counts >= 128', () => {
      const largeAccountsTx = buildMinimalTx({
        numSignatures: 1,
        versionByte: 0x80,
        staticAccountCount: 130,
        signerAddresses: [KEY_2],
      });

      const signers = decodeSolanaTransactionSigners(largeAccountsTx);
      expect(signers).toHaveLength(1);
      expect(signers[0].address).toBe(KEY_2);
    });

    it('rejects malformed, unsupported-version, or truncated transactions', () => {
      expect(() => decodeSolanaTransactionSigners('')).toThrow(
        'Invalid base64 Solana transaction',
      );
      expect(() => decodeSolanaTransactionSigners('not-base64!!!')).toThrow(
        'Invalid base64 Solana transaction',
      );

      // Zero signatures
      expect(() =>
        decodeSolanaTransactionSigners(
          Buffer.from([0, 0, 0, 0, 1]).toString('base64'),
        ),
      ).toThrow('at least one signature');

      // Unsupported v1 transaction
      expect(() =>
        decodeSolanaTransactionSigners(
          buildMinimalTx({ versionByte: 0x81, signerAddresses: [KEY_1] }),
        ),
      ).toThrow('Unsupported Solana transaction version: 1');

      // Header mismatch: numRequiredSignatures !== numSignatures
      expect(() =>
        decodeSolanaTransactionSigners(
          buildMinimalTx({
            numSignatures: 1,
            numRequiredSignatures: 2,
            staticAccountCount: 2,
          }),
        ),
      ).toThrow('Invalid Solana transaction signature header counts');

      // Fewer static accounts than required signatures
      expect(() =>
        decodeSolanaTransactionSigners(
          buildMinimalTx({
            numSignatures: 2,
            numRequiredSignatures: 2,
            staticAccountCount: 1,
          }),
        ),
      ).toThrow('fewer static accounts');

      // Non-canonical compact-u16 length [0x80, 0x00]
      expect(() =>
        decodeSolanaTransactionSigners(
          Buffer.from([0x80, 0x00, ...new Uint8Array(70)]).toString('base64'),
        ),
      ).toThrow('Non-canonical Solana compact-u16 length');

      // Truncated payload
      expect(() =>
        decodeSolanaTransactionSigners(
          Buffer.from([1, 2, 3, 4]).toString('base64'),
        ),
      ).toThrow('Truncated Solana transaction payload');
    });
  });

  describe('solana_signMessage mapping & account scoping', () => {
    it('maps valid base58 message and connected pubkey to Snap base64 signMessage', () => {
      const mapped = mapSignMessageRequest({
        connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
        scope: SOLANA_MAINNET,
        params: {
          pubkey: KEY_1,
          message: 'Cn8eVZg', // "hello" in base58
        },
      });

      expect(mapped).toStrictEqual({
        signerAddress: KEY_1,
        request: {
          method: 'signMessage',
          params: {
            account: { address: KEY_1 },
            message: Buffer.from('hello', 'utf8').toString('base64'),
          },
        },
      });
    });

    it('rejects unconnected pubkey without falling back to the first connected account', () => {
      expect(() =>
        mapSignMessageRequest({
          connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
          scope: SOLANA_MAINNET,
          params: {
            pubkey: KEY_2,
            message: 'Cn8eVZg',
          },
        }),
      ).toThrow('not connected for this scope');
    });

    it('rejects pubkey connected only on a different scope', () => {
      expect(() =>
        mapSignMessageRequest({
          connectedAddresses: [`${SOLANA_DEVNET}:${KEY_1}` as CaipAccountId],
          scope: SOLANA_MAINNET,
          params: {
            pubkey: KEY_1,
            message: 'Cn8eVZg',
          },
        }),
      ).toThrow('not connected for this scope');
    });

    it('rejects invalid pubkey, empty/invalid base58 message, and invalid Snap response', () => {
      expect(() =>
        mapSignMessageRequest({
          connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
          scope: SOLANA_MAINNET,
          params: { pubkey: 'not-a-solana-address', message: 'Cn8eVZg' },
        }),
      ).toThrow('Invalid Solana pubkey');

      expect(() =>
        mapSignMessageRequest({
          connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
          scope: SOLANA_MAINNET,
          params: { pubkey: KEY_1, message: '0OIl' },
        }),
      ).toThrow('valid base58');

      expect(() =>
        mapSignMessageRequest({
          connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
          scope: SOLANA_MAINNET,
          params: { pubkey: KEY_1, message: '' },
        }),
      ).toThrow('Invalid Solana message');

      expect(
        mapSignMessageResponse({
          signature: '5eyktSig',
          signedMessage: 'aGVsbG8=',
          signatureType: 'ed25519',
        }),
      ).toStrictEqual({ signature: '5eyktSig' });

      expect(() =>
        mapSignMessageResponse({
          signature: '',
          signedMessage: 'aGVsbG8=',
          signatureType: 'ed25519',
        }),
      ).toThrow('Invalid signMessage response');
    });
  });

  describe('solana_signTransaction mapping & account scoping', () => {
    it('maps legacy and v0 transactions, stripping legacyTransaction fields', () => {
      const legacyMapped = mapSignTransactionRequest({
        connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
        scope: SOLANA_MAINNET,
        params: {
          transaction: LEGACY_SINGLE_UNSIGNED_B64,
          feePayer: KEY_1,
          recentBlockhash: '11111111111111111111111111111111',
          instructions: [],
          options: { preflightCommitment: 'confirmed', minContextSlot: 42 },
        },
      });

      expect(legacyMapped).toStrictEqual({
        signerAddress: KEY_1,
        request: {
          method: 'signTransaction',
          params: {
            account: { address: KEY_1 },
            transaction: LEGACY_SINGLE_UNSIGNED_B64,
            scope: SOLANA_MAINNET,
            options: { preflightCommitment: 'confirmed', minContextSlot: 42 },
          },
        },
      });

      const v0Mapped = mapSignTransactionRequest({
        connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
        scope: SOLANA_MAINNET,
        params: { transaction: V0_SINGLE_UNSIGNED_B64 },
      });

      expect(v0Mapped).toStrictEqual({
        signerAddress: KEY_1,
        request: {
          method: 'signTransaction',
          params: {
            account: { address: KEY_1 },
            transaction: V0_SINGLE_UNSIGNED_B64,
            scope: SOLANA_MAINNET,
          },
        },
      });
    });

    it('resolves non-first connected signer and prefers unsigned connected signer for multi-signer txs', () => {
      // Both KEY_1 and KEY_2 connected; tx requires only KEY_2 (built via minimal tx)
      const txOnlyK2 = buildMinimalTx({
        numSignatures: 1,
        signerAddresses: [KEY_2],
      });
      const mappedOnlyK2 = mapSignTransactionRequest({
        connectedAddresses: [
          `${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId,
          `${SOLANA_MAINNET}:${KEY_2}` as CaipAccountId,
        ],
        scope: SOLANA_MAINNET,
        params: { transaction: txOnlyK2 },
      });
      expect(mappedOnlyK2.signerAddress).toBe(KEY_2);

      // Both KEY_1 and KEY_2 connected; V0_MULTI_K1_SIGNED_B64 already has KEY_1 signed, KEY_2 unsigned
      const mappedNextUnsigned = mapSignTransactionRequest({
        connectedAddresses: [
          `${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId,
          `${SOLANA_MAINNET}:${KEY_2}` as CaipAccountId,
        ],
        scope: SOLANA_MAINNET,
        params: { transaction: V0_MULTI_K1_SIGNED_B64 },
      });
      expect(mappedNextUnsigned.signerAddress).toBe(KEY_2);

      // V0_MULTI_UNSIGNED_B64 has both unsigned; selected priority order (KEY_1 first) wins
      const mappedSelectedFirst = mapSignTransactionRequest({
        connectedAddresses: [
          `${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId,
          `${SOLANA_MAINNET}:${KEY_2}` as CaipAccountId,
        ],
        scope: SOLANA_MAINNET,
        params: { transaction: V0_MULTI_UNSIGNED_B64 },
      });
      expect(mappedSelectedFirst.signerAddress).toBe(KEY_1);

      // Co-signed tx [KEY_1 (unconnected ephemeral), KEY_2 (connected)] -> resolves KEY_2
      const mappedCosigned = mapSignTransactionRequest({
        connectedAddresses: [`${SOLANA_MAINNET}:${KEY_2}` as CaipAccountId],
        scope: SOLANA_MAINNET,
        params: { transaction: LEGACY_MULTI_K2_SIGNED_B64 },
      });
      expect(mappedCosigned.signerAddress).toBe(KEY_2);
    });

    it.each([
      ['legacy', LEGACY_MULTI_UNSIGNED_B64],
      ['v0', V0_MULTI_UNSIGNED_B64],
      ['legacy with dapp-signed fee payer', LEGACY_FEE_PAYER_SIGNED_K1_K2_B64],
    ])(
      'still maps partial signing when more than one connected signer is unsigned (%s)',
      (_label, transaction) => {
        const mapped = mapSignTransactionRequest({
          connectedAddresses: [
            `${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId,
            `${SOLANA_MAINNET}:${KEY_2}` as CaipAccountId,
          ],
          scope: SOLANA_MAINNET,
          params: { transaction },
        });

        expect(mapped.signerAddress).toBe(KEY_1);
        expect(mapped.request.params.account).toStrictEqual({
          address: KEY_1,
        });
      },
    );

    it.each([
      [
        'legacy with unconnected unsigned co-signer',
        LEGACY_K1_WITH_EPHEMERAL_UNSIGNED_B64,
      ],
      ['v0 with unconnected unsigned co-signer', V0_MULTI_UNSIGNED_B64],
    ])(
      'still maps partial signing when an unconnected required signer is unsigned (%s)',
      (_label, transaction) => {
        const mapped = mapSignTransactionRequest({
          connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
          scope: SOLANA_MAINNET,
          params: { transaction },
        });

        expect(mapped.signerAddress).toBe(KEY_1);
        expect(mapped.request.params.account).toStrictEqual({
          address: KEY_1,
        });
      },
    );

    it('rejects when no required signer is connected for scope (never falls back to first account)', () => {
      expect(() =>
        mapSignTransactionRequest({
          connectedAddresses: [`${SOLANA_MAINNET}:${KEY_2}` as CaipAccountId],
          scope: SOLANA_MAINNET,
          params: { transaction: LEGACY_SINGLE_UNSIGNED_B64 },
        }),
      ).toThrow('does not require a signature from any connected account');

      expect(() =>
        mapSignTransactionRequest({
          connectedAddresses: [
            `${SOLANA_MAINNET}:${EPHEMERAL_KEY}` as CaipAccountId,
          ],
          scope: SOLANA_MAINNET,
          params: { transaction: V0_SINGLE_UNSIGNED_B64 },
        }),
      ).toThrow('does not require a signature from any connected account');

      expect(() =>
        mapSignTransactionRequest({
          connectedAddresses: [`${SOLANA_DEVNET}:${KEY_1}` as CaipAccountId],
          scope: SOLANA_MAINNET,
          params: { transaction: LEGACY_SINGLE_UNSIGNED_B64 },
        }),
      ).toThrow('No connected Solana accounts for the requested scope');
    });

    it('rejects invalid or unauthorized explicit params.pubkey on transactions', () => {
      expect(() =>
        mapSignTransactionRequest({
          connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
          scope: SOLANA_MAINNET,
          params: {
            transaction: V0_MULTI_UNSIGNED_B64,
            pubkey: KEY_2,
          },
        }),
      ).toThrow('not connected for this scope');

      expect(() =>
        mapSignTransactionRequest({
          connectedAddresses: [
            `${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId,
            `${SOLANA_MAINNET}:${KEY_2}` as CaipAccountId,
          ],
          scope: SOLANA_MAINNET,
          params: {
            transaction: LEGACY_SINGLE_UNSIGNED_B64, // only KEY_1 is required signer
            pubkey: KEY_2,
          },
        }),
      ).toThrow('not a required signer');
    });

    it('maps Snap signTransaction response extracting the authorizing signer signature', () => {
      const response = mapSignTransactionResponse({
        result: { signedTransaction: LEGACY_MULTI_K2_SIGNED_B64 },
        signerAddress: KEY_2,
      });

      expect(response).toStrictEqual({
        signature: base58.encode(Buffer.from(LEGACY_MULTI_K2_SIG_HEX, 'hex')),
        transaction: LEGACY_MULTI_K2_SIGNED_B64,
      });

      const fullResponse = mapSignTransactionResponse({
        result: { signedTransaction: LEGACY_MULTI_FULLY_SIGNED_B64 },
        signerAddress: KEY_2,
      });
      expect(fullResponse.signature).toBe(
        base58.encode(Buffer.from(LEGACY_MULTI_K2_SIG_HEX, 'hex')),
      );
    });

    it('rejects Snap signTransaction responses missing a signature for the signer', () => {
      expect(() =>
        mapSignTransactionResponse({
          result: { signedTransaction: LEGACY_MULTI_K2_SIGNED_B64 },
          signerAddress: KEY_1, // KEY_1 slot is all zeros
        }),
      ).toThrow('does not contain a signature from the requested signer');

      expect(() =>
        mapSignTransactionResponse({
          result: { signedTransaction: '' },
          signerAddress: KEY_1,
        }),
      ).toThrow('Invalid signTransaction response');
    });
  });

  describe('solana_signAndSendTransaction mapping & account scoping', () => {
    it('maps v0 transaction and picks supported sendOptions/options', () => {
      const mapped = mapSignAndSendTransactionRequest({
        connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
        scope: SOLANA_MAINNET,
        params: {
          transaction: V0_SINGLE_UNSIGNED_B64,
          sendOptions: {
            skipPreflight: true,
            preflightCommitment: 'processed',
            commitment: 'finalized',
            maxRetries: 3,
            minContextSlot: 100,
          },
        },
      });

      expect(mapped).toStrictEqual({
        signerAddress: KEY_1,
        request: {
          method: 'signAndSendTransaction',
          params: {
            account: { address: KEY_1 },
            transaction: V0_SINGLE_UNSIGNED_B64,
            scope: SOLANA_MAINNET,
            options: {
              skipPreflight: true,
              preflightCommitment: 'processed',
              commitment: 'finalized',
              maxRetries: 3,
              minContextSlot: 100,
            },
          },
        },
      });

      expect(
        mapSignAndSendTransactionResponse({ signature: '5eyktTxSig' }),
      ).toStrictEqual({ signature: '5eyktTxSig' });
    });

    it.each([
      ['legacy, both connected signers unsigned', LEGACY_MULTI_UNSIGNED_B64],
      ['v0, both connected signers unsigned', V0_MULTI_UNSIGNED_B64],
      [
        'legacy, dapp-signed fee payer plus two unsigned connected signers',
        LEGACY_FEE_PAYER_SIGNED_K1_K2_B64,
      ],
    ])(
      'rejects with invalid params when more than one connected required signer is unsigned (%s)',
      (_label, transaction) => {
        let thrown: unknown;
        try {
          mapSignAndSendTransactionRequest({
            connectedAddresses: [
              `${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId,
              `${SOLANA_MAINNET}:${KEY_2}` as CaipAccountId,
            ],
            scope: SOLANA_MAINNET,
            params: { transaction },
          });
        } catch (error) {
          thrown = error;
        }

        expect(thrown).toMatchObject({
          code: -32602,
          message:
            'Solana transaction requires signatures from more than one of your connected accounts and cannot be signed and sent in one request',
        });
      },
    );

    it('rejects an explicit pubkey that leaves another connected required signer unsigned', () => {
      // KEY_2 already signed; KEY_1 (connected) would remain unsigned
      expect(() =>
        mapSignAndSendTransactionRequest({
          connectedAddresses: [
            `${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId,
            `${SOLANA_MAINNET}:${KEY_2}` as CaipAccountId,
          ],
          scope: SOLANA_MAINNET,
          params: { transaction: LEGACY_MULTI_K2_SIGNED_B64, pubkey: KEY_2 },
        }),
      ).toThrow('more than one of your connected accounts');
    });

    it.each([
      [
        'legacy, unconnected unsigned co-signer',
        LEGACY_K1_WITH_EPHEMERAL_UNSIGNED_B64,
        undefined,
      ],
      ['v0, unconnected unsigned co-signer', V0_MULTI_UNSIGNED_B64, undefined],
      [
        'legacy, dapp-signed fee payer plus unconnected unsigned co-signer',
        LEGACY_FEE_PAYER_SIGNED_K1_K2_B64,
        undefined,
      ],
      [
        'explicit pubkey with unconnected unsigned co-signer',
        LEGACY_K1_WITH_EPHEMERAL_UNSIGNED_B64,
        KEY_1,
      ],
    ])(
      'rejects with invalid params when an unconnected required signer is unsigned (%s)',
      (_label, transaction, pubkey) => {
        let thrown: unknown;
        try {
          mapSignAndSendTransactionRequest({
            connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
            scope: SOLANA_MAINNET,
            params:
              pubkey !== undefined ? { transaction, pubkey } : { transaction },
          });
        } catch (error) {
          thrown = error;
        }

        expect(thrown).toMatchObject({
          code: -32602,
          message:
            'Solana transaction is missing required signatures from accounts not connected for this scope and cannot be signed and sent in one request',
        });
      },
    );

    it.each([
      [
        'single required signer',
        LEGACY_SINGLE_UNSIGNED_B64,
        [KEY_1, KEY_2],
        KEY_1,
      ],
      [
        'dapp-signed fee payer plus one connected signer',
        LEGACY_FEE_PAYER_SIGNED_K1_B64,
        [KEY_1, KEY_2],
        KEY_1,
      ],
      [
        'unconnected required signer already signed (legacy)',
        LEGACY_MULTI_K2_SIGNED_B64,
        [KEY_1],
        KEY_1,
      ],
      [
        'unconnected required signer already signed (v0)',
        V0_MULTI_K1_SIGNED_B64,
        [KEY_2],
        KEY_2,
      ],
      [
        'other connected signer already signed (legacy)',
        LEGACY_MULTI_K2_SIGNED_B64,
        [KEY_1, KEY_2],
        KEY_1,
      ],
      [
        'other connected signer already signed (v0)',
        V0_MULTI_K1_SIGNED_B64,
        [KEY_1, KEY_2],
        KEY_2,
      ],
    ])(
      'maps signAndSend when only the selected connected signer is unsigned (%s)',
      (_label, transaction, connected, expectedSigner) => {
        const mapped = mapSignAndSendTransactionRequest({
          connectedAddresses: connected.map(
            (address): CaipAccountId => `${SOLANA_MAINNET}:${address}`,
          ),
          scope: SOLANA_MAINNET,
          params: { transaction },
        });

        expect(mapped.signerAddress).toBe(expectedSigner);
        expect(mapped.request.params.account).toStrictEqual({
          address: expectedSigner,
        });
      },
    );

    it('rejects unconnected signer and malformed Snap response', () => {
      expect(() =>
        mapSignAndSendTransactionRequest({
          connectedAddresses: [`${SOLANA_MAINNET}:${KEY_2}` as CaipAccountId],
          scope: SOLANA_MAINNET,
          params: { transaction: V0_SINGLE_UNSIGNED_B64 },
        }),
      ).toThrow('does not require a signature from any connected account');

      expect(() =>
        mapSignAndSendTransactionResponse({ signature: '' }),
      ).toThrow('Invalid signAndSendTransaction response');
    });
  });
});
