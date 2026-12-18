import type {
  CopyTradeIntentResponse,
  CreateCopyTradeIntentOptions,
} from '../types';
import type { Endpoint, SocialRequest } from './request';

export interface CopyTradeEndpoints {
  createCopyTradeIntent: Endpoint<
    CopyTradeIntentResponse,
    [CreateCopyTradeIntentOptions]
  >;
}

export const copyTradeEndpoints = (
  request: SocialRequest,
): CopyTradeEndpoints => ({
  async createCopyTradeIntent(body, options) {
    return request('createCopyTradeIntent', '/api/v1/copy-trade-intents', {
      ...options,
      method: 'POST',
      body,
    });
  },
});
