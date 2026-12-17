import type {
  BlockedContentResponse,
  BlockedProfilesResponse,
  BlockOptions,
  FetchBlockedListOptions,
  ModerationStatusResponse,
  UnblockProfileOptions,
} from '../types';
import { withQuery, type Endpoint, type SocialRequest } from './request';

export interface SocialAppealRequest {
  email: string;
  description: string;
  title?: string;
}

export interface SocialAppealResponse {
  ticketId: string;
}

export interface ModerationEndpoints {
  block: Endpoint<void, [BlockOptions]>;
  unblockProfile: Endpoint<void, [UnblockProfileOptions]>;
  fetchBlockedProfiles: Endpoint<
    BlockedProfilesResponse,
    [FetchBlockedListOptions?]
  >;
  fetchBlockedContent: Endpoint<
    BlockedContentResponse,
    [FetchBlockedListOptions?]
  >;
  fetchModerationStatus: Endpoint<ModerationStatusResponse>;
  submitSocialAppeal: Endpoint<SocialAppealResponse, [SocialAppealRequest]>;
}

export const moderationEndpoints = (
  request: SocialRequest,
): ModerationEndpoints => ({
  async block(body, options) {
    return request('block', '/api/v1/moderation/block', {
      ...options,
      method: 'PUT',
      body,
      response: 'void',
    });
  },

  async unblockProfile({ profileId }, options) {
    return request(
      'unblockProfile',
      `/api/v1/moderation/blocks/profiles/${encodeURIComponent(profileId)}`,
      { ...options, method: 'DELETE', response: 'void' },
    );
  },

  async fetchBlockedProfiles(params, options) {
    return request(
      'fetchBlockedProfiles',
      withQuery('/api/v1/moderation/blocks/profiles', {
        cursor: params?.cursor,
      }),
      options,
    );
  },

  async fetchBlockedContent(params, options) {
    return request(
      'fetchBlockedContent',
      withQuery('/api/v1/moderation/blocks/content', {
        cursor: params?.cursor,
      }),
      options,
    );
  },

  async fetchModerationStatus(options) {
    return request(
      'fetchModerationStatus',
      '/api/v1/moderation/status',
      options,
    );
  },

  async submitSocialAppeal(body, options) {
    const result = await request<SocialAppealResponse>(
      'submitSocialAppeal',
      '/api/v1/appeal',
      { ...options, method: 'POST', body },
    );
    if (typeof result?.ticketId !== 'string' || !result.ticketId.trim()) {
      throw new TypeError('Missing Social appeal ticket ID');
    }
    return result;
  },
});
