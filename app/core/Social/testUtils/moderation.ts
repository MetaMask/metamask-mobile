import type {
  BlockedContentResponse,
  BlockedProfilesResponse,
  ModerationStatusResponse,
} from '../client/types';
import { createAuthorComment } from './positions';
import { createProfileSummary } from './profiles';

export const createBlockedProfilesResponse = (
  overrides: Partial<BlockedProfilesResponse> = {},
): BlockedProfilesResponse => ({
  items: [
    {
      blockedAt: 1_735_819_500,
      reason: null,
      profile: createProfileSummary(),
    },
  ],
  cursor: null,
  ...overrides,
});

export const createBlockedContentResponse = (
  overrides: Partial<BlockedContentResponse> = {},
): BlockedContentResponse => {
  const { uid, text, timestamp } = createAuthorComment();
  return {
    items: [
      {
        type: 'comment',
        id: uid,
        text,
        createdAt: timestamp,
        author: createProfileSummary(),
        blockedAt: timestamp + 120,
        reason: null,
      },
    ],
    cursor: null,
    ...overrides,
  };
};

export const createModerationStatusResponse = (
  overrides: Partial<ModerationStatusResponse> = {},
): ModerationStatusResponse => ({
  banned: false,
  bannedAt: null,
  reason: null,
  ...overrides,
});
