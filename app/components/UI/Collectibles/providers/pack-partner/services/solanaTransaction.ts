import { getCompiledTransactionMessageDecoder } from '@solana/transaction-messages';
import { getTransactionDecoder } from '@solana/transactions';
import { createPackPartnerError } from './errors';

// Both Pack Partner networks currently use the same SPL Memo program.
const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';

/** Binds the API's recovery memo to the exact wire transaction passed on to the Snap. */
export function getPackPartnerBlockhash(wire: string, memo: string): string {
  try {
    const { messageBytes } = getTransactionDecoder().decode(
      Buffer.from(wire, 'base64'),
    );
    const message = getCompiledTransactionMessageDecoder().decode(messageBytes);
    const memos = message.instructions.filter(
      (instruction) =>
        message.staticAccounts[instruction.programAddressIndex] ===
        MEMO_PROGRAM,
    );
    const data = memos[0]?.data;
    if (
      memos.length === 1 &&
      data &&
      Buffer.from(data).equals(Buffer.from(memo, 'utf8')) &&
      memo.trim()
    ) {
      return message.lifetimeToken;
    }
  } catch {
    // Discard parser errors, which may include the raw transaction.
  }
  throw createPackPartnerError({ code: 'INVALID_RESPONSE' });
}
