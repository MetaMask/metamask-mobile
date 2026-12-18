import Engine from '#app/core/Engine';
import type { CopyTradeIntentResponse } from '../types';
import {
  buildCopyTradeIntentOptions,
  type CopyTradeIntent,
} from '../domain/copyTradeIntent';
import { isSocialCancellation } from '../errors';
import { getSocialScope } from '../session/lifecycle';
import { reportSocialFailure } from '#app/util/social/socialServiceTelemetry';

export async function createCopyTradeIntent(
  intent: CopyTradeIntent,
): Promise<CopyTradeIntentResponse> {
  // Dispatch synchronously before Quick Buy submits the trade.
  return Engine.controllerMessenger.call(
    'SocialDataService:createCopyTradeIntent',
    getSocialScope(),
    buildCopyTradeIntentOptions(intent),
  );
}

function reportIntentFailure(error: unknown): void {
  if (isSocialCancellation(error)) return;
  try {
    reportSocialFailure(error, { operation: 'create_copy_trade_intent' });
  } catch {
    // Logging must not throw into the trade flow either.
  }
}

/**
 * Fire-and-forget copy-trade intents. A copy must never fail, wait on, or
 * surface an error to the trade it rides along with, so building the intents
 * and dispatching them are isolated.
 *
 * @param buildIntent - Returns the intent to send; undefined sends nothing.
 */
export function postCopyTradeIntent(
  buildIntent: () => CopyTradeIntent | undefined,
): void {
  try {
    const intent = buildIntent();
    if (intent) {
      createCopyTradeIntent(intent).catch(reportIntentFailure);
    }
  } catch (error) {
    reportIntentFailure(error);
  }
}
