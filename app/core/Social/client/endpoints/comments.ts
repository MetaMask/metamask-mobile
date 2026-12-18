import type {
  CommentEngagement,
  CommentTranslation,
  CreateSwapCommentOptions,
  ReactToCommentOptions,
  RemoveCommentReactionOptions,
  SwapCommentResponse,
  TranslateCommentOptions,
} from '../types';
import type { Endpoint, SocialRequest } from './request';

export interface CommentEndpoints {
  reactToComment: Endpoint<CommentEngagement, [ReactToCommentOptions]>;
  removeCommentReaction: Endpoint<
    CommentEngagement,
    [RemoveCommentReactionOptions]
  >;
  createSwapComment: Endpoint<SwapCommentResponse, [CreateSwapCommentOptions]>;
  translateComment: Endpoint<CommentTranslation, [TranslateCommentOptions]>;
}

const commentPath = (commentId: string): string =>
  `/api/v1/swap-comment/${encodeURIComponent(commentId)}`;

export const commentEndpoints = (request: SocialRequest): CommentEndpoints => ({
  async reactToComment({ commentId, emotion }, options) {
    return request('reactToComment', `${commentPath(commentId)}/reaction`, {
      ...options,
      method: 'PUT',
      body: { emotion },
    });
  },

  async removeCommentReaction({ commentId }, options) {
    return request(
      'removeCommentReaction',
      `${commentPath(commentId)}/reaction`,
      { ...options, method: 'DELETE' },
    );
  },

  async createSwapComment(body, options) {
    return request('createSwapComment', '/api/v1/swap-comments', {
      ...options,
      method: 'POST',
      body,
    });
  },

  async translateComment({ commentId, targetLanguage }, options) {
    return request('translateComment', `${commentPath(commentId)}/translate`, {
      ...options,
      method: 'POST',
      body: { targetLanguage },
    });
  },
});
