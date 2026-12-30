import type { ProfileSummary } from './profiles';

export type BlockOptions = { reason?: string } & (
  | { profileId: string; commentId?: never; replyId?: never }
  | { commentId: string; profileId?: never; replyId?: never }
  | { replyId: string; profileId?: never; commentId?: never }
);

export interface UnblockProfileOptions {
  profileId: string;
}
export interface FetchBlockedListOptions {
  cursor?: string;
}

interface BlockDetails {
  blockedAt: number;
  reason: string | null;
}

export type BlockedProfile = BlockDetails & { profile: ProfileSummary };

export type BlockedContentType = 'comment' | 'reply';

export type BlockedContent = BlockDetails & {
  type: BlockedContentType;
  id: string;
  text: string;
  createdAt: number;
  author: ProfileSummary | null;
};

export interface BlockedProfilesResponse {
  items: BlockedProfile[];
  cursor: string | null;
}

export interface BlockedContentResponse {
  items: BlockedContent[];
  cursor: string | null;
}

export interface ModerationStatusResponse {
  banned: boolean;
  bannedAt: number | null;
  reason: string | null;
}

export interface SocialAppealRequest {
  email: string;
  description: string;
  title?: string;
}

export interface SocialAppealResponse {
  ticketId: string;
}
