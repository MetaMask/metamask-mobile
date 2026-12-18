import type { CreateCopyTradeIntentOptions } from '../client/types';
import { reportSocialFailure } from '../telemetry/requests';
import { createCopyTradeIntent } from './sharing';

/**
 * Fire-and-forget copy-trade intents. A copy must never fail, wait on, or
 * surface an error to the trade it rides along with, so building the intents
 * and dispatching them are isolated. HTTP attempts are reported by the client.
 *
 * @param buildIntent - Returns the intent to send; undefined sends nothing.
 */
export function postCopyTradeIntent(
  buildIntent: () => CreateCopyTradeIntentOptions | undefined,
): void {
  try {
    const intent = buildIntent();
    if (intent) {
      createCopyTradeIntent(intent).catch(() => undefined);
    }
  } catch (error) {
    try {
      reportSocialFailure(error, {
        operation: 'create_copy_trade_intent',
      });
    } catch {
      // Logging must not throw into the trade flow either.
    }
  }
}
