import type {
  PackPartnerBuybackOperation,
  PackPartnerCard,
  PackPartnerSale,
  PackPartnerPackOperation,
  PackPartnerPackOperationStatus,
} from '../types/packPartner';

const RESUMABLE_STATUSES = new Set<PackPartnerPackOperationStatus>([
  'generated',
  'submitted',
  'paid',
]);

/**
 * Whether `completePack` can still move the operation forward.
 *
 * @param operation - Pack operation.
 * @returns True for generated, submitted and paid.
 */
export const isOperationResumable = (
  operation: PackPartnerPackOperation,
): boolean => RESUMABLE_STATUSES.has(operation.status);

/**
 * Show submitted and paid purchases, unfinished card reveals, expirations and
 * failures. A Turbo payout without a card has no reveal to resume.
 *
 * @param operations - Operations of the account, by memo.
 * @returns The operations needing attention.
 */
export const getAttentionOperations = (
  operations: Record<string, PackPartnerPackOperation> | undefined,
): PackPartnerPackOperation[] =>
  Object.values(operations ?? {})
    .filter(({ status, revealCompleted, turboPayoutAmount }) => {
      if (status === 'opened') {
        return !revealCompleted && turboPayoutAmount === undefined;
      }
      return (
        status === 'submitted' ||
        status === 'paid' ||
        status === 'expired' ||
        status === 'failed'
      );
    })
    .sort((a, b) => b.createdAt - a.createdAt || b.memo.localeCompare(a.memo));

/** Optional fields a transition may set or remove. */
const PATCHABLE_OPTIONAL_KEYS = [
  'transaction',
  'signature',
  'turboPayoutAmount',
  'cardId',
  'result',
] as const satisfies readonly (keyof PackPartnerPackOperation)[];

/**
 * A transition: the new status, plus optional fields to set (a value) or to
 * remove (`undefined`). Required fields other than the status never change.
 */
export type OperationPatch = Pick<PackPartnerPackOperation, 'status'> &
  Partial<
    Pick<PackPartnerPackOperation, (typeof PATCHABLE_OPTIONAL_KEYS)[number]>
  >;

/**
 * Applies a transition. Undefined patch values remove the field, and the
 * previous error is cleared.
 *
 * @param operation - Current operation.
 * @param patch - New status and optional fields to change.
 * @param now - Epoch ms, stored as `updatedAt`.
 * @returns The new operation.
 */
export const patchOperation = (
  operation: PackPartnerPackOperation,
  patch: OperationPatch,
  now: number,
): PackPartnerPackOperation => {
  const { error: _error, ...current } = operation;
  const next: PackPartnerPackOperation = {
    ...current,
    ...patch,
    updatedAt: now,
  };
  PATCHABLE_OPTIONAL_KEYS.forEach((key) => {
    if (next[key] === undefined) {
      delete next[key];
    }
  });
  return next;
};

/**
 * Sale state shown on a card for a buyback operation.
 *
 * @param sale - Buyback operation of the card, if any.
 * @returns The display sale, or undefined.
 */
export const toCardSale = (
  sale: PackPartnerBuybackOperation | undefined,
): PackPartnerSale | undefined =>
  sale && {
    status: sale.status,
    amount: sale.amount,
    updatedAt: sale.updatedAt,
    ...(sale.signature ? { signature: sale.signature } : {}),
  };

/**
 * Shows the account's buyback operations on its cards. A card keeps its own
 * sale (an automatic Turbo payout) when it has no buyback operation.
 * Unchanged cards keep their reference.
 *
 * @param cards - Cards to display.
 * @param sales - Buyback operations of the account, by cardId.
 * @returns Cards with the current session’s sale state.
 */
export const withCardJournal = (
  cards: PackPartnerCard[],
  sales: Record<string, PackPartnerBuybackOperation> | undefined,
): PackPartnerCard[] =>
  sales
    ? cards.map((card) => {
        const sale = toCardSale(sales[card.cardId]);
        return sale ? { ...card, sale } : card;
      })
    : cards;
