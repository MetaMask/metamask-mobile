import type { TransactionMeta } from '@metamask/transaction-controller';
import type { TransactionData } from '@metamask/transaction-pay-controller';

/** Local only. Pay copies the reference from the snapshot used to obtain a quote. */
export type ExecutionTransaction = TransactionMeta & {
  executionReference?: string;
};
export type ExecutionQuotes = NonNullable<TransactionData['quotes']>;
export type ExecutionCheck = (quotes: ExecutionQuotes) => void;
export type ExecutionGuard = (
  transaction: ExecutionTransaction,
  phase: 'sign' | 'publish',
) => Promise<ExecutionCheck> | undefined;

const guards = new Map<string, ExecutionGuard>();

/** Engine owners replace their registration on re-init and release it on teardown. */
export function registerExecutionGuard(
  owner: string,
  guard: ExecutionGuard,
): () => void {
  guards.set(owner, guard);
  return () => {
    if (guards.get(owner) === guard) guards.delete(owner);
  };
}

/** A guarded transaction cannot fall through after its owner has gone away. */
export async function prepareExecution(
  transaction: ExecutionTransaction,
  phase: 'sign' | 'publish',
): Promise<ExecutionCheck | undefined> {
  const prepared = await Promise.all(
    Array.from(
      guards,
      async ([owner, guard]): Promise<ExecutionCheck | undefined> => {
        const check = await guard(transaction, phase);
        if (!check) return undefined;
        return (quotes) => {
          if (guards.get(owner) !== guard) {
            throw new Error('Execution guard changed');
          }
          check(quotes);
        };
      },
    ),
  );
  const checks = prepared.filter((check) => check !== undefined);
  if (!checks.length) {
    if (transaction.executionReference !== undefined) {
      throw new Error('Missing execution guard');
    }
    return undefined;
  }
  return (quotes) => checks.forEach((check) => check(quotes));
}
