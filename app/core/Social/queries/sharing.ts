import type { SocialOgImageRequest } from '../client/endpoints';
import type {
  CopyTradeIntentResponse,
  CreateCopyTradeIntentOptions,
} from '../client/types';
import { isSocialReady, onSocialSessionReset } from '../session';
import { socialApiClient } from '../client/instance';
import { requestOptions } from './requestPolicy';

// These imperative writes don't change cached resources. Start immediately
// (before swap signing for copy intents), without an offline queue or replay.
async function writeForViewer<TResult>(
  write: (signal: AbortSignal) => Promise<TResult>,
  signal?: AbortSignal,
): Promise<TResult> {
  if (!isSocialReady() || signal?.aborted) {
    throw new Error('Social session unavailable');
  }
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  const release = onSocialSessionReset(abort);
  signal?.addEventListener('abort', abort);
  try {
    const result = await write(controller.signal);
    if (controller.signal.aborted || !isSocialReady()) {
      throw new Error('Social session unavailable');
    }
    return result;
  } finally {
    release();
    signal?.removeEventListener('abort', abort);
  }
}

export const createSocialOgImage = async (
  body: SocialOgImageRequest,
  signal?: AbortSignal,
): Promise<string> =>
  writeForViewer(
    async (active) =>
      socialApiClient.createSocialOgImage(body, requestOptions(active)),
    signal,
  );

export const createCopyTradeIntent = async (
  body: CreateCopyTradeIntentOptions,
): Promise<CopyTradeIntentResponse> =>
  writeForViewer(async (signal) =>
    socialApiClient.createCopyTradeIntent(body, requestOptions(signal)),
  );
