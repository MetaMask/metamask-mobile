import { SocialEvent } from '../analytics/socialEvents';
import {
  buildPerpsPostTradeComposerParams,
  buildSpotPostTradeComposerParams,
} from './postTradeComposerParams';
import type {
  SocialPostPerpsPreview,
  SocialPostTradePreview,
} from '../SocialPostComposerView/SocialPostComposerView.types';

jest.mock('../../../../core/NavigationService', () => ({
  navigation: { navigate: jest.fn() },
}));

const spotPreview = {
  tokenAddress: '0xpump',
} as unknown as SocialPostTradePreview;

const perpsPreview = {
  tokenAddress: 'ETH',
} as unknown as SocialPostPerpsPreview;

describe('buildSpotPostTradeComposerParams', () => {
  it('sends the post trigger on the composer params', () => {
    const params = buildSpotPostTradeComposerParams({
      transactionHash: '0xabc',
      chain: 'base',
      preview: spotPreview,
      postTrigger: SocialEvent.PostTrigger.FILL_TOAST,
    });

    expect(params.postTrigger).toBe('fill_toast');
  });
});

describe('buildPerpsPostTradeComposerParams', () => {
  it('sends the post trigger on the composer params', () => {
    const params = buildPerpsPostTradeComposerParams({
      orderId: '42',
      preview: perpsPreview,
      postTrigger: SocialEvent.PostTrigger.FILL_SHARE_SHEET,
    });

    expect(params.postTrigger).toBe('fill_share_sheet');
  });
});
