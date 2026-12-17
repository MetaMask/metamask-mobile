import Engine from '../../../../core/Engine';

interface ResolveFundingSourceParams {
  fundingChannelId?: string;
  existingId?: string | null;
  /**
   * When set, the controller finds or creates the source for this Money
   * account address. A stored wallet source id is not reused.
   */
  moneyAccountAddress?: string;
  /** Initial funded vault. Ignored when a verified source id is present. */
  fundedVault?: 'standard' | 'premium';
}

export async function resolveImmersveFundingSourceId({
  fundingChannelId,
  existingId,
  moneyAccountAddress,
  fundedVault,
}: ResolveFundingSourceParams): Promise<string> {
  const controller = Engine.context.CardController;
  if (moneyAccountAddress) {
    return controller.resolveMoneyAccountFundingSourceId(moneyAccountAddress, {
      ...(existingId ? { existingId } : {}),
      ...(fundingChannelId ? { fundingChannelId } : {}),
      ...(fundedVault ? { fundedVault } : {}),
    });
  }
  if (existingId) {
    return existingId;
  }
  const existing = await controller.getFundingSources();
  const match = fundingChannelId
    ? existing.find((source) => source.fundingChannelId === fundingChannelId)
    : existing[0];
  const resolved = match ?? (await controller.createFundingSource());
  return resolved.id;
}
