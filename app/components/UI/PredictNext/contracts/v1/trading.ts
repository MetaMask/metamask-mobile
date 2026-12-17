import {
  type AnyStruct,
  array,
  enums,
  literal,
  mask,
  nullable,
  number,
  object,
  optional,
  refine,
  size,
  string,
  unknown,
} from '@metamask/superstruct';
import BigNumber from 'bignumber.js';
import { PredictError, PredictErrorCode } from '../../errors';
import type {
  PredictBuyOrderPreview,
  PredictBuyOrderReceipt,
  PredictOrderPreview,
  PredictOrderReceipt,
  PredictUnresolvedOrdersPage,
  PredictTimestamp,
  PredictSellOrderPreview,
  PredictSellOrderReceipt,
} from '../../types';
import { amount, decimal, signedAmount, timestamp } from './primitives';

const venueId = literal('kalshi');
const entityId = refine(
  string(),
  'PredictEntityId',
  (value) => value.length > 0,
);
const side = enums(['yes', 'no'] as const);

/** A positive contract count in hundredths. BigNumber reads the number's
 * shortest decimal form, so values such as 0.29 are not misjudged by
 * floating-point multiplication. */
const positiveContracts = refine(
  number(),
  'PredictPositiveContracts',
  (value) =>
    Number.isFinite(value) &&
    value > 0 &&
    (new BigNumber(value).decimalPlaces() ?? Infinity) <= 2,
);

const feeSource = enums(['venue', 'metamask'] as const);

const feeComponentSchema = object({
  // Structured source, never a display label: the client keys the source
  // into its own localized fee names.
  source: feeSource,
  amount,
});

/** Shared Preview header quoted for either action. `limitPrice` rides both:
 * the worst per-contract price the quote walked (the worst ask on a buy,
 * the worst bid on a sell) — the commit signs its yes-leg form. */
const previewHeader = {
  previewId: entityId,
  venueId,
  marketId: entityId,
  side,
  averagePrice: decimal,
  limitPrice: decimal,
  fee: amount,
  feeBreakdown: size(array(feeComponentSchema), 1, Infinity),
  expiresAt: timestamp,
};

/** A Kalshi buy opts in to hundredths of a contract. A sell offers and
 * quotes the held count, in hundredths too (PRED-1664). */
const buyPreviewSchema = object({
  ...previewHeader,
  estimatedContracts: positiveContracts,
  action: literal('buy'),
  requestedAmount: amount,
  orderAmount: amount,
  totalDebit: amount,
  potentialPayout: amount,
  potentialProfit: signedAmount,
});

const sellPreviewSchema = object({
  ...previewHeader,
  estimatedContracts: positiveContracts,
  action: literal('sell'),
  requestedContracts: positiveContracts,
  estimatedProceeds: amount,
  estimatedNetProceeds: amount,
});

/** Receipt statuses of a committed Order operation, as defined in CONTEXT.md.
 * `pending` and `submitted` are in-progress projections;
 * `reconciliation_required` is projected while the backend keeps resolving
 * the true outcome. `needs_manual_review` means the scan is too old to sign
 * and the outcome is unknown. */
const receiptStatus = enums([
  'pending',
  'submitted',
  'filled',
  'partially_filled',
  'not_filled',
  'rejected',
  'reconciliation_required',
  'needs_manual_review',
] as const);

/** Why the venue refused the Order. Usually sent with `rejected`, but the
 * backend may attach it to other statuses (e.g. `needs_manual_review`), so
 * it is not checked against `status`. */
const orderRejectionCode = enums([
  'insufficient_balance',
  'insufficient_position',
  'market_closed',
  'venue_rejected',
] as const);

/** Shared Receipt header reported for either action. `quotedContracts`
 * accepts hundredths for both: a receipt reports an Order already
 * committed, so it must parse whatever count the backend reports. */
const receiptHeader = {
  operationId: entityId,
  previewId: entityId,
  venueId,
  marketId: entityId,
  side,
  status: receiptStatus,
  rejectionCode: optional(orderRejectionCode),
  quotedContracts: positiveContracts,
  venueOrderId: nullable(entityId),
  averageFillPrice: nullable(decimal),
  fee: nullable(amount),
};

const buyReceiptSchema = object({
  ...receiptHeader,
  action: literal('buy'),
  filledContracts: nullable(amount),
  requestedMaxSpend: amount,
  actualSpend: nullable(amount),
  actualDebit: optional(amount),
  chargedFee: optional(amount),
  // Full resolution value of the filled contracts; each binary contract
  // pays one settlement unit. Present only for non-zero fills.
  payoutExposure: nullable(amount),
});

const sellReceiptSchema = object({
  ...receiptHeader,
  action: literal('sell'),
  // Fill fields are projected as fixed-point decimal strings, identical
  // across actions; '0.00' is a reported zero-fill outcome.
  filledContracts: nullable(amount),
  actualProceeds: nullable(amount),
  netProceeds: nullable(amount),
});

/** Action-specific fields of the other action. Absent-not-null (ADR-0001):
 * a variant carrying the other action's fields fails validation instead of
 * being masked away. `limitPrice` is deliberately absent from both lists:
 * it is a shared Preview field — the worst ask on a buy, the worst bid on a
 * sell — and the deployed backend reports it on buy Previews, so the buy
 * schema masks it rather than rejecting it. */
const BUY_ONLY_PREVIEW_FIELDS = [
  'requestedAmount',
  'orderAmount',
  'totalDebit',
  'potentialPayout',
  'potentialProfit',
] as const;
const SELL_ONLY_PREVIEW_FIELDS = [
  'requestedContracts',
  'estimatedProceeds',
  'estimatedNetProceeds',
] as const;
const BUY_ONLY_RECEIPT_FIELDS = [
  'requestedMaxSpend',
  'actualSpend',
  'actualDebit',
  'chargedFee',
  'payoutExposure',
] as const;
const SELL_ONLY_RECEIPT_FIELDS = ['actualProceeds', 'netProceeds'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const assertFieldsAbsent = (
  value: Record<string, unknown>,
  fieldNames: readonly string[],
): void => {
  const present = fieldNames.filter((fieldName) =>
    Object.hasOwn(value, fieldName),
  );
  if (present.length > 0) {
    throw new Error(
      `Cross-action fields must be absent: ${present.join(', ')}`,
    );
  }
};

/**
 * Branches a raw Order response on its Order Action. Version tolerance
 * (ADR-0001): a backend predating the action contract sends the buy-only
 * shape with `action` absent, so absence means buy — normalized to
 * `action: 'buy'` on the parsed value. An explicit `action: 'sell'` parses
 * the sell variant, and any other action fails. The absent-not-null rule is
 * unchanged: a variant carrying the other action's fields fails validation
 * rather than being masked away.
 */
const parseOrderActionVariant = <TPreview>(
  value: Record<string, unknown>,
  buySchema: AnyStruct,
  sellSchema: AnyStruct,
  buyOnlyFields: readonly string[],
  sellOnlyFields: readonly string[],
  kind: string,
): TPreview => {
  if (Object.hasOwn(value, 'action') && value.action !== 'buy') {
    if (value.action === 'sell') {
      assertFieldsAbsent(value, buyOnlyFields);
      return mask(value, sellSchema) as unknown as TPreview;
    }
    throw new Error(`${kind} must carry a buy or sell action.`);
  }
  assertFieldsAbsent(value, sellOnlyFields);
  return mask(
    Object.hasOwn(value, 'action') ? value : { ...value, action: 'buy' },
    buySchema,
  ) as unknown as TPreview;
};

/**
 * Parses a server Order Preview response, branching on the Order Action per
 * the shared version-tolerant rules. All quoted values are backend-owned;
 * anything the backend does not send fails validation, and a variant
 * carrying the other action's fields fails validation rather than being
 * masked away.
 */
export const parsePredictOrderPreview = (
  value: unknown,
): PredictOrderPreview => {
  try {
    if (!isRecord(value)) {
      throw new Error('Order Preview must be an object.');
    }
    return parseOrderActionVariant<
      PredictBuyOrderPreview | PredictSellOrderPreview
    >(
      value,
      buyPreviewSchema,
      sellPreviewSchema,
      BUY_ONLY_PREVIEW_FIELDS,
      SELL_ONLY_PREVIEW_FIELDS,
      'Order Preview',
    );
  } catch {
    throw PredictError.from(PredictErrorCode.INVALID_RESPONSE);
  }
};

/**
 * Parses a server Order Receipt response for a committed Order, branching on
 * the Order Action per the shared version-tolerant rules. One Order produces
 * exactly one receipt; in-progress and reconciliation-required statuses
 * observe through GET only. Nullable fill fields arrive as explicit nulls
 * until the Venue reports them. Anything the backend does not send fails
 * validation, and a variant carrying the other action's
 * fields fails validation rather than being masked away.
 */
export const parsePredictOrderReceipt = (
  value: unknown,
): PredictOrderReceipt => {
  try {
    if (!isRecord(value)) {
      throw new Error('Order Receipt must be an object.');
    }
    return parseOrderActionVariant<
      PredictBuyOrderReceipt | PredictSellOrderReceipt
    >(
      value,
      buyReceiptSchema,
      sellReceiptSchema,
      BUY_ONLY_RECEIPT_FIELDS,
      SELL_ONLY_RECEIPT_FIELDS,
      'Order Receipt',
    );
  } catch {
    throw PredictError.from(PredictErrorCode.INVALID_RESPONSE);
  }
};

const unresolvedOrdersPageSchema = object({
  operations: size(
    array(
      object({
        previewId: entityId,
        receipt: unknown(),
        createdAt: timestamp,
        submittedAt: nullable(timestamp),
      }),
    ),
    0,
    100,
  ),
  nextCursor: optional(size(string(), 1, 4096)),
});

/** Discovery carries safe operation references and canonical receipts only;
 * credential/body additions are masked at this boundary. */
export const parsePredictUnresolvedOrdersPage = (
  value: unknown,
): PredictUnresolvedOrdersPage => {
  try {
    const page = mask(value, unresolvedOrdersPageSchema);
    const seen = new Set<string>();
    const operations = page.operations.map((operation) => {
      const receipt = parsePredictOrderReceipt(operation.receipt);
      if (
        receipt.previewId !== operation.previewId ||
        ![
          'pending',
          'submitted',
          'reconciliation_required',
          'needs_manual_review',
        ].includes(receipt.status) ||
        seen.has(operation.previewId)
      ) {
        throw new Error('Invalid unresolved operation.');
      }
      seen.add(operation.previewId);
      return {
        ...operation,
        receipt,
        createdAt: operation.createdAt as PredictTimestamp,
        submittedAt: operation.submittedAt as PredictTimestamp | null,
      };
    });
    return {
      operations,
      ...(page.nextCursor && { nextCursor: page.nextCursor }),
    };
  } catch {
    throw PredictError.from(PredictErrorCode.INVALID_RESPONSE);
  }
};
