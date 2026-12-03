import type {
  CollectiblesSocialApiClient,
  CollectiblesPackFeedItem,
  CollectiblesCardFeedItem,
  CollectiblesComment,
} from './CollectiblesSocialApi.types';
import fixture from './fixtures/social.json';

const emptyPage = { items: [], nextCursor: null };
const post = fixture.post as CollectiblesPackFeedItem;
const comment = fixture.comment as CollectiblesComment;

/** Sample Social responses for previewing screens before the Social API is connected. */
export class MockCollectiblesSocialApiClient
  implements CollectiblesSocialApiClient
{
  async getPackSocialContext(
    _request: Parameters<
      CollectiblesSocialApiClient['getPackSocialContext']
    >[0],
  ): ReturnType<CollectiblesSocialApiClient['getPackSocialContext']> {
    return {};
  }
  async getLeaderboard(
    _request: Parameters<CollectiblesSocialApiClient['getLeaderboard']>[0],
  ): ReturnType<CollectiblesSocialApiClient['getLeaderboard']> {
    return emptyPage;
  }
  async getFeed(
    _request: Parameters<CollectiblesSocialApiClient['getFeed']>[0],
  ): ReturnType<CollectiblesSocialApiClient['getFeed']> {
    return { items: [post], nextCursor: null };
  }
  async getProfile(
    _request: Parameters<CollectiblesSocialApiClient['getProfile']>[0],
  ): ReturnType<CollectiblesSocialApiClient['getProfile']> {
    return fixture.profile;
  }
  async setFollow(
    _request: Parameters<CollectiblesSocialApiClient['setFollow']>[0],
  ): ReturnType<CollectiblesSocialApiClient['setFollow']> {
    return fixture.profile;
  }
  async getProfileFavoritePacks(
    _request: Parameters<
      CollectiblesSocialApiClient['getProfileFavoritePacks']
    >[0],
  ): ReturnType<CollectiblesSocialApiClient['getProfileFavoritePacks']> {
    return [];
  }
  async getProfileCollectibles(
    _request: Parameters<
      CollectiblesSocialApiClient['getProfileCollectibles']
    >[0],
  ): ReturnType<CollectiblesSocialApiClient['getProfileCollectibles']> {
    return emptyPage;
  }
  async getProfilePokedex(
    _request: Parameters<CollectiblesSocialApiClient['getProfilePokedex']>[0],
  ): ReturnType<CollectiblesSocialApiClient['getProfilePokedex']> {
    return { entries: [], completedCount: 0, totalCount: 0 };
  }
  async getComments(
    _request: Parameters<CollectiblesSocialApiClient['getComments']>[0],
  ): ReturnType<CollectiblesSocialApiClient['getComments']> {
    return { items: [comment], nextCursor: null };
  }
  async addComment(
    _request: Parameters<CollectiblesSocialApiClient['addComment']>[0],
  ): ReturnType<CollectiblesSocialApiClient['addComment']> {
    return comment;
  }
  async setReaction(
    _request: Parameters<CollectiblesSocialApiClient['setReaction']>[0],
  ): ReturnType<CollectiblesSocialApiClient['setReaction']> {
    return post;
  }
  async shareCards(
    _request: Parameters<CollectiblesSocialApiClient['shareCards']>[0],
  ): ReturnType<CollectiblesSocialApiClient['shareCards']> {
    return fixture.shared as CollectiblesCardFeedItem;
  }
}
