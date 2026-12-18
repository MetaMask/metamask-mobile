import { socialApiClient } from '../client/instance';
import type { CopyTradeIntentResponse } from '../client/types/copyTrade';
import {
  buildCopyTradeIntentOptions,
  type CopyTradeIntent,
} from '../domain/copyTradeIntent';
import { reportSocialFailure } from '../telemetry/requests';
import { writeForViewer } from './requestPolicy';

export async function createCopyTradeIntent(
  intent: CopyTradeIntent,
): Promise<CopyTradeIntentResponse> {
  const body = buildCopyTradeIntentOptions(intent);
  return writeForViewer(async (options) =>
    socialApiClient.createCopyTradeIntent(body, options),
  );
}

/**
 * Fire-and-forget copy-trade intents. A copy must never fail, wait on, or
 * surface an error to the trade it rides along with, so building the intents
 * and dispatching them are isolated. HTTP attempts are reported by the client.
 *
 * @param buildIntent - Returns the intent to send; undefined sends nothing.
 */
export function postCopyTradeIntent(
  buildIntent: () => CopyTradeIntent | undefined,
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
