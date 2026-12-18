import { address, getProgramDerivedAddress } from '@solana/addresses';
import { bytesToBase64 } from '@metamask/byte-utils';
import { base58 } from 'ethers/lib/utils';

const ASSOCIATED_SPL_PROGRAM_ADDRESS =
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';

const SPL_PROGRAM_ADDRESS = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

const SIGNATURE_LENGTH = 64;
const TRANSFER_CHECKED_INSTRUCTION = 12;

/**
 * Build an unsigned legacy Solana transaction that transfers a token from the
 * owner's associated token account back to itself.
 *
 * Built by hand to avoid a Solana SDK dependency. All counts are below 128, so
 * every compact-u16 length fits in a single byte.
 *
 * @param options - Transfer options.
 * @param options.amount - Raw token amount.
 * @param options.blockhash - Recent blockhash.
 * @param options.decimals - Token decimals.
 * @param options.mint - Token mint address, owned by the Token program.
 * @param options.owner - Owner and fee payer address.
 * @returns The base64 encoded unsigned transaction.
 */
export async function buildSolanaTokenSelfTransfer({
  amount,
  blockhash,
  decimals,
  mint,
  owner,
}: {
  amount: number;
  blockhash: string;
  decimals: number;
  mint: string;
  owner: string;
}): Promise<string> {
  const tokenAccount = await getAssociatedTokenAddress(owner, mint);

  // Signer and writable first, then writable, then read-only.
  const accountKeys = [owner, tokenAccount, mint, SPL_PROGRAM_ADDRESS];

  // Source, mint, destination, owner.
  const instructionAccounts = [1, 2, 1, 0];
  const instructionData = [
    TRANSFER_CHECKED_INSTRUCTION,
    ...encodeU64(amount),
    decimals,
  ];

  const message = [
    // Header: one signer, no read-only signers, two read-only accounts.
    1,
    0,
    2,
    accountKeys.length,
    ...accountKeys.flatMap((key) => [...base58.decode(key)]),
    ...base58.decode(blockhash),
    // One instruction using the token program.
    1,
    3,
    instructionAccounts.length,
    ...instructionAccounts,
    instructionData.length,
    ...instructionData,
  ];

  const transaction = Uint8Array.from([
    1,
    ...new Array(SIGNATURE_LENGTH).fill(0),
    ...message,
  ]);

  return bytesToBase64(transaction);
}

async function getAssociatedTokenAddress(
  owner: string,
  mint: string,
): Promise<string> {
  const [tokenAccount] = await getProgramDerivedAddress({
    programAddress: address(ASSOCIATED_SPL_PROGRAM_ADDRESS),
    seeds: [owner, SPL_PROGRAM_ADDRESS, mint].map((key) => base58.decode(key)),
  });

  return tokenAccount;
}

function encodeU64(value: number): number[] {
  const bytes = [];
  let remaining = value;

  for (let i = 0; i < 8; i++) {
    bytes.push(remaining % 256);
    remaining = Math.floor(remaining / 256);
  }

  return bytes;
}
