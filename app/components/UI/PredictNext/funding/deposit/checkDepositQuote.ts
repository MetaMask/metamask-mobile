import {
  TransactionPayStrategy,
  type TransactionData,
} from '@metamask/transaction-pay-controller';
import type { TransactionMeta } from '@metamask/transaction-controller';
import { isPlainObject } from '@metamask/utils';
import { DepositSigningRefusal } from './depositRefusal';
import { decodeUsdcTransfer } from './usdcTransfer';

/** Bind the executable quote to the exact transfer checked by beforePublish.
 * Relay retains its provider request. Server keeps the recipient in the
 * normalized request and the target asset and amount on the original output.
 */
export function checkDepositQuote(
  transaction: TransactionMeta,
  quotes: TransactionData['quotes'],
): void {
  const executable =
    quotes?.filter(
      ({ strategy }) => strategy !== TransactionPayStrategy.None,
    ) ?? [];
  if (executable.length === 0) {
    return; // Direct route: the wallet executes the checked transaction itself.
  }
  const [quote] = executable;
  const transfer = decodeUsdcTransfer(transaction.txParams.data);
  const token = transaction.txParams.to?.toLowerCase();
  const chainId = Number(transaction.chainId);
  const { request, original } = quote;
  if (
    executable.length !== 1 ||
    !transfer ||
    !token ||
    !request?.isTrueExactOutput ||
    request.atomic === false ||
    request.isMaxAmount ||
    request.isPostQuote ||
    quote.requiresSecondLeg ||
    quote.isInputBased ||
    request.recipient?.toLowerCase() !== transfer.recipient ||
    request.targetAmountMinimum !== transfer.baseUnits.toString() ||
    Number(request.targetChainId) !== chainId ||
    request.targetTokenAddress?.toLowerCase() !== token ||
    !isPlainObject(original)
  ) {
    throw new DepositSigningRefusal('plan_mismatch');
  }
  if (quote.strategy === TransactionPayStrategy.Relay) {
    const body = original.request;
    if (
      isPlainObject(body) &&
      body.enableTrueExactOutput === true &&
      body.tradeType === 'EXACT_OUTPUT' &&
      body.destinationChainId === chainId &&
      typeof body.destinationCurrency === 'string' &&
      body.destinationCurrency.toLowerCase() === token &&
      typeof body.recipient === 'string' &&
      body.recipient.toLowerCase() === transfer.recipient &&
      body.amount === request.targetAmountMinimum
    )
      return;
  } else if (quote.strategy === TransactionPayStrategy.Server) {
    const output = original.output;
    if (
      isPlainObject(output) &&
      typeof output.asset === 'string' &&
      output.asset.toLowerCase() === `eip155:${chainId}/erc20:${token}` &&
      output.raw === request.targetAmountMinimum
    )
      return;
  }
  throw new DepositSigningRefusal('plan_mismatch');
}
