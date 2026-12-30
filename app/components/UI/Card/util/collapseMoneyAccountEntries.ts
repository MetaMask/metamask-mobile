import { FundingStatus, type CardFundingToken } from '../types';
import { MONEY_ACCOUNT_DISPLAY_SYMBOL } from './vedaToken';

const isMoneyAccountRow = (token: CardFundingToken): boolean =>
  token.isMoneyAccountEntry === true ||
  token.displaySymbol === MONEY_ACCOUNT_DISPLAY_SYMBOL;

const rowKey = (token: CardFundingToken): string =>
  `${token.walletAddress?.toLowerCase() ?? ''}-${token.caipChainId}`;

const holdsMoney = (token: CardFundingToken): boolean =>
  Number.parseFloat(token.spendableBalance) > 0;

const isDelegated = (token: CardFundingToken): boolean =>
  token.fundingStatus !== FundingStatus.NotEnabled;

const priorityOf = (token: CardFundingToken): number =>
  token.priority ?? Number.POSITIVE_INFINITY;

const isBetterRow = (
  candidate: CardFundingToken,
  current: CardFundingToken,
): boolean => {
  if (holdsMoney(candidate) !== holdsMoney(current)) {
    return holdsMoney(candidate);
  }
  if (isDelegated(candidate) !== isDelegated(current)) {
    return isDelegated(candidate);
  }
  return priorityOf(candidate) < priorityOf(current);
};

/**
 * Shows the two vault tokens of one Money Account as a single row.
 *
 * The row is the vault the card can spend from now. It keeps the best priority
 * of the pair, so the list order does not change when the money moves. Rows
 * that belong to different Money Accounts stay separate.
 */
export const collapseMoneyAccountEntries = (
  tokens: CardFundingToken[],
): CardFundingToken[] => {
  const rows = new Map<string, CardFundingToken>();
  let hasPair = false;

  for (const token of tokens) {
    if (!isMoneyAccountRow(token)) {
      continue;
    }
    const key = rowKey(token);
    const current = rows.get(key);
    if (!current) {
      rows.set(key, token);
      continue;
    }
    hasPair = true;
    const shown = isBetterRow(token, current) ? token : current;
    const priority = Math.min(priorityOf(token), priorityOf(current));
    rows.set(key, {
      ...shown,
      priority: Number.isFinite(priority) ? priority : undefined,
    });
  }

  if (!hasPair) {
    return tokens;
  }

  const placed = new Set<string>();
  return tokens.flatMap((token) => {
    if (!isMoneyAccountRow(token)) {
      return [token];
    }
    const key = rowKey(token);
    if (placed.has(key)) {
      return [];
    }
    placed.add(key);
    return [rows.get(key) ?? token];
  });
};
