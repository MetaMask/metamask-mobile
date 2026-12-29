import type {
  PackPartnerBuybackOperation,
  PackPartnerPackOperation,
} from './types/packPartner';

/** Current signing and reveal sessions by wallet. The server owns durable receipts. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PackPartnerState = {
  operations: Record<string, Record<string, PackPartnerPackOperation>>;
  sales: Record<string, Record<string, PackPartnerBuybackOperation>>;
};

export const getDefaultPackPartnerState = (): PackPartnerState => ({
  operations: {},
  sales: {},
});
