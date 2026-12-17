import Clipboard from '@react-native-clipboard/clipboard';
import { Platform } from 'react-native';
import Share from 'react-native-share';
import { createDeferredPromise } from '@metamask/utils';
import { SOCIAL_SHARE_OPEN_GRAPH_IMAGE_URL } from './socialShareOpenGraph';
import {
  buildSocialLongShareUrl,
  buildSocialPostDeeplink,
  buildSocialTraderDeeplink,
  buildSocialTraderPositionDeeplink,
  buildSocialTraderPositionShareContent,
  buildSocialTraderShareContent,
  copySocialPostLink,
  createSocialBranchShortUrl,
  resolveSocialShareImageUrl,
  shareSocialPost,
  shareSocialProfile,
  shareSocialTraderPosition,
  toSocialBranchDeeplinkPath,
  withSocialShareMarker,
} from './socialTraderDeeplink';
import type { SocialOgImageRequest } from '#app/core/Social';
import { withSocialSharePromoCode } from './socialSharePromoCode';
import { rewriteBranchUri } from '../../../../core/DeeplinkManager/DeeplinkManager';

const mockCreateBranchUniversalObject = jest.fn();
const mockCreateSocialOgImage = jest.fn();
const DEFAULT_CARD_URL = SOCIAL_SHARE_OPEN_GRAPH_IMAGE_URL;
const GENERATED_CARD_URL =
  'https://social.test/api/v1/og-images/card-1.png?v=1';

jest.mock('#app/core/Social', () => ({
  ...jest.requireActual('#app/core/Social'),
  createSocialOgImage: (...args: unknown[]) => mockCreateSocialOgImage(...args),
}));

const mockResolveSocialSharePromoCode = jest.fn();

jest.mock('./socialSharePromoCode', () => ({
  ...jest.requireActual('./socialSharePromoCode'),
  resolveSocialSharePromoCode: () => mockResolveSocialSharePromoCode(),
}));

beforeEach(() => {
  mockResolveSocialSharePromoCode.mockReset();
  mockResolveSocialSharePromoCode.mockResolvedValue(undefined);
});

jest.mock('react-native-branch', () => ({
  __esModule: true,
  default: {
    createBranchUniversalObject: (...args: unknown[]) =>
      mockCreateBranchUniversalObject(...args),
  },
}));

jest.mock('react-native-share', () => ({
  __esModule: true,
  default: {
    open: jest.fn(),
  },
}));

const flush = async () => {
  for (let step = 0; step < 20; step += 1) {
    await Promise.resolve();
  }
};

const PROFILE_URL = 'https://link.metamask.io/social/profile?traderId=trader-1';

describe('buildSocialTraderDeeplink', () => {
  it('builds the social trader universal link for a trader id', () => {
    expect(buildSocialTraderDeeplink('trader-1')).toBe(PROFILE_URL);
  });

  it('encodes reserved characters in the trader id', () => {
    expect(buildSocialTraderDeeplink('trader id/a?b')).toBe(
      'https://link.metamask.io/social/profile?traderId=trader+id%2Fa%3Fb',
    );
  });
});

describe('buildSocialTraderPositionDeeplink', () => {
  it('builds the social trader position universal link', () => {
    expect(buildSocialTraderPositionDeeplink('position-1', 'trader-1')).toBe(
      'https://link.metamask.io/social/profile/position?positionId=position-1&traderId=trader-1',
    );
  });
});

describe('buildSocialPostDeeplink', () => {
  it('uses the comment id as one path segment and puts the trader in the query', () => {
    const url = buildSocialPostDeeplink('comment/With?Case', 'trader/1');

    expect(url).toBe(
      'https://link.metamask.io/social/post/comment%2FWith%3FCase?traderId=trader%2F1',
    );
  });
});

describe('buildSocialTraderPositionShareContent', () => {
  const positionUrl =
    'https://link.metamask.io/social/profile/position?positionId=position-1&traderId=trader-1';

  it('shares the position URL only as the url on iOS', () => {
    expect(
      buildSocialTraderPositionShareContent('position-1', 'trader-1', 'ios'),
    ).toEqual({ url: positionUrl });
  });

  it('shares the position URL as the message on Android', () => {
    expect(
      buildSocialTraderPositionShareContent(
        'position-1',
        'trader-1',
        'android',
      ),
    ).toEqual({ message: positionUrl });
  });
});

describe('buildSocialTraderShareContent', () => {
  it('shares the profile URL only as the url on iOS', () => {
    expect(buildSocialTraderShareContent('trader-1', 'ios')).toEqual({
      url: PROFILE_URL,
    });
  });

  it('shares the profile URL as the message on Android', () => {
    expect(buildSocialTraderShareContent('trader-1', 'android')).toEqual({
      message: PROFILE_URL,
    });
  });
});

const profilePreview = {
  title: 'Dip Spicy Maxi on MetaMask',
  description: "See Dip Spicy Maxi's trades on MetaMask",
  imageUrl: SOCIAL_SHARE_OPEN_GRAPH_IMAGE_URL,
};
const PROFILE_LONG_SHARE_URL = buildSocialLongShareUrl(
  PROFILE_URL,
  profilePreview,
);

describe('buildSocialLongShareUrl', () => {
  it('adds Open Graph and Twitter preview data to the navigation URL', () => {
    const result = buildSocialLongShareUrl(PROFILE_URL, profilePreview);

    const url = new URL(result);
    expect(url.searchParams.get('traderId')).toBe('trader-1');
    expect(url.searchParams.get('$og_title')).toBe(profilePreview.title);
    expect(url.searchParams.get('$og_description')).toBe(
      profilePreview.description,
    );
    expect(url.searchParams.get('$og_image_url')).toBe(profilePreview.imageUrl);
    expect(url.searchParams.get('$twitter_card')).toBe('summary_large_image');
    expect(url.searchParams.get('$twitter_title')).toBe(profilePreview.title);
    expect(url.searchParams.get('$twitter_description')).toBe(
      profilePreview.description,
    );
  });

  it('returns the navigation URL when preview data is unavailable', () => {
    expect(buildSocialLongShareUrl(PROFILE_URL)).toBe(PROFILE_URL);
  });
});

const shortUrl = 'https://metamask.app.link/social-profile';
/** What the share sheet gets: Branch's short link plus the share marker. */
const sharedShortUrl = `${shortUrl}?share=1`;

const mockShortLink = (url: string | Promise<{ url: string }>) => {
  const generateShortUrl = jest.fn(() =>
    typeof url === 'string' ? Promise.resolve({ url }) : url,
  );
  const release = jest.fn();
  mockCreateBranchUniversalObject.mockResolvedValueOnce({
    generateShortUrl,
    release,
  });
  return { generateShortUrl, release };
};

describe('shared post links', () => {
  beforeEach(() => {
    mockCreateBranchUniversalObject.mockReset();
    jest.mocked(Clipboard.setString).mockClear();
    jest.mocked(Share.open).mockReset();
  });

  it('copies the same marked Branch URL as the native share sheet', async () => {
    jest.mocked(Share.open).mockResolvedValue({ success: true, message: '' });
    const shareBranch = mockShortLink(shortUrl);
    const copyBranch = mockShortLink(shortUrl);
    const route = 'social/post/comment-1?traderId=trader-1';

    await shareSocialPost('comment-1', 'trader-1');
    const copied = await copySocialPostLink('comment-1', 'trader-1');

    expect(copied).toBe(true);
    expect(Clipboard.setString).toHaveBeenCalledWith(sharedShortUrl);
    expect(Share.open).toHaveBeenCalledTimes(1);
    expect(Share.open).toHaveBeenCalledWith({
      [Platform.OS === 'ios' ? 'url' : 'message']: sharedShortUrl,
      failOnCancel: false,
    });
    for (const branch of [shareBranch, copyBranch]) {
      expect(branch.generateShortUrl).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ $deeplink_path: route }),
      );
    }
  });

  it('copies the canonical post URL when Branch returns no usable short link', async () => {
    mockShortLink('not a url');

    await copySocialPostLink('comment-1', 'trader-1');

    expect(Clipboard.setString).toHaveBeenCalledWith(
      'https://link.metamask.io/social/post/comment-1?traderId=trader-1&share=1',
    );
    expect(Share.open).not.toHaveBeenCalled();
  });
});

describe('toSocialBranchDeeplinkPath', () => {
  it('keeps the route ids on the path', () => {
    expect(
      toSocialBranchDeeplinkPath(
        buildSocialTraderPositionDeeplink('pepe base', 'trader/1'),
      ),
    ).toBe('social/profile/position?positionId=pepe+base&traderId=trader%2F1');
  });

  it('round-trips through rewriteBranchUri to the same link', () => {
    const canonicalUrl = buildSocialTraderPositionDeeplink(
      'pepe base',
      'trader/1',
    );
    expect(
      rewriteBranchUri('https://metamask-alternate.app.link/AbCdEf', {
        '+clicked_branch_link': true,
        $deeplink_path: toSocialBranchDeeplinkPath(canonicalUrl),
      }),
    ).toBe(canonicalUrl);
  });

  it('round-trips a single post through the Branch rewrite', () => {
    const canonicalUrl = buildSocialPostDeeplink(
      'b624115c-6302-4c03-9029-28c7f608e602',
      'trader-1',
    );

    const opened = rewriteBranchUri(
      'https://metamask-alternate.app.link/AbCdEf',
      {
        '+clicked_branch_link': true,
        $deeplink_path: toSocialBranchDeeplinkPath(canonicalUrl),
      },
    );

    expect(opened).toBe(canonicalUrl);
  });

  it('carries ref through rewriteBranchUri so the opened link has the promo code', () => {
    const canonicalUrl = withSocialSharePromoCode(
      buildSocialTraderDeeplink('trader-1'),
      '8F3A21',
    );
    const opened = rewriteBranchUri(
      'https://metamask-alternate.app.link/AbCdEf',
      {
        '+clicked_branch_link': true,
        $deeplink_path: toSocialBranchDeeplinkPath(canonicalUrl),
      },
    );

    expect(opened).toBe(canonicalUrl);
    expect(new URL(opened as string).searchParams.get('ref')).toBe('8F3A21');
  });
});

describe('withSocialShareMarker', () => {
  it('adds share=1 to a short link', () => {
    expect(withSocialShareMarker('https://link.metamask.io/5Hx1mqKPV7b')).toBe(
      'https://link.metamask.io/5Hx1mqKPV7b?share=1',
    );
  });

  it('keeps an existing query and sets share only once', () => {
    expect(
      withSocialShareMarker(
        'https://link.metamask.io/social/profile?traderId=trader-1&share=0',
      ),
    ).toBe('https://link.metamask.io/social/profile?traderId=trader-1&share=1');
  });

  it('returns a value that is not a URL unchanged', () => {
    expect(withSocialShareMarker('not a url')).toBe('not a url');
  });
});

describe('createSocialBranchShortUrl', () => {
  beforeEach(() => {
    mockCreateBranchUniversalObject.mockReset();
  });

  it('sends the preview on the universal object and the route on the link, with no web URL to scrape', async () => {
    const { generateShortUrl, release } = mockShortLink(shortUrl);

    await expect(
      createSocialBranchShortUrl(PROFILE_URL, 'social/profile', profilePreview),
    ).resolves.toBe(shortUrl);

    expect(mockCreateBranchUniversalObject).toHaveBeenCalledWith(
      'social/profile',
      {
        locallyIndex: false,
        publiclyIndex: false,
        title: profilePreview.title,
        contentDescription: profilePreview.description,
        contentImageUrl: profilePreview.imageUrl,
      },
    );
    expect(generateShortUrl).toHaveBeenCalledWith(
      { feature: 'share', channel: 'social' },
      {
        $deeplink_path: 'social/profile',
        $twitter_card: 'summary_large_image',
        $twitter_title: profilePreview.title,
        $twitter_description: profilePreview.description,
        $custom_meta_tags: JSON.stringify({
          'twitter:image': profilePreview.imageUrl,
          'twitter:image:src': profilePreview.imageUrl,
        }),
      },
    );
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('leaves out Twitter keys when there is no preview', async () => {
    const { generateShortUrl } = mockShortLink(shortUrl);

    await createSocialBranchShortUrl(PROFILE_URL, 'social/profile');

    expect(generateShortUrl).toHaveBeenCalledWith(
      { feature: 'share', channel: 'social' },
      {
        $deeplink_path: 'social/profile',
      },
    );
  });

  it('returns the canonical url when Branch fails or returns a non-https url', async () => {
    mockCreateBranchUniversalObject.mockRejectedValueOnce(
      new Error('branch down'),
    );
    await expect(
      createSocialBranchShortUrl(PROFILE_URL, 'social/profile', profilePreview),
    ).resolves.toBe(PROFILE_URL);

    mockShortLink('http://metamask.app.link/insecure');
    await expect(
      createSocialBranchShortUrl(PROFILE_URL, 'social/profile', profilePreview),
    ).resolves.toBe(PROFILE_URL);
  });

  it('returns the canonical url when Branch does not answer in time', async () => {
    jest.useFakeTimers();
    mockCreateBranchUniversalObject.mockReturnValueOnce(
      new Promise(() => undefined),
    );

    const pending = createSocialBranchShortUrl(
      PROFILE_URL,
      'social/profile',
      profilePreview,
      50,
    );
    await jest.advanceTimersByTimeAsync(50);

    await expect(pending).resolves.toBe(PROFILE_URL);
    jest.useRealTimers();
  });
});

describe('OS share completion', () => {
  const openShare = Share.open as jest.Mock;
  const originalOs = Platform.OS;

  beforeEach(() => {
    openShare.mockReset();
    mockCreateBranchUniversalObject.mockReset();
  });

  afterEach(() => {
    jest.replaceProperty(Platform, 'OS', originalOs);
  });

  it('counts an iOS share and ignores an iOS dismiss', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const onShared = jest.fn();
    mockShortLink(shortUrl);
    openShare.mockResolvedValueOnce({ success: true, message: 'shared' });

    shareSocialProfile('trader-1', onShared, profilePreview);
    await flush();

    expect(openShare).toHaveBeenCalledWith({
      url: sharedShortUrl,
      failOnCancel: false,
    });
    expect(onShared).toHaveBeenCalledTimes(1);

    onShared.mockClear();
    openShare.mockResolvedValueOnce({
      success: false,
      dismissedAction: true,
      message: '',
    });
    shareSocialProfile('trader-1', onShared);
    await flush();
    expect(onShared).not.toHaveBeenCalled();
  });

  it('counts an Android share and ignores an Android dismiss', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const onShared = jest.fn();
    const positionUrl =
      'https://link.metamask.io/social/profile/position?positionId=position-1&traderId=trader-1';
    openShare.mockResolvedValueOnce({ success: true, message: 'shared' });

    shareSocialTraderPosition('position-1', 'trader-1', onShared);
    await flush();

    expect(openShare).toHaveBeenCalledWith({
      message: `${positionUrl}&share=1`,
      failOnCancel: false,
    });
    expect(onShared).toHaveBeenCalledTimes(1);

    onShared.mockClear();
    openShare.mockResolvedValueOnce({
      success: false,
      dismissedAction: true,
      message: '',
    });
    shareSocialTraderPosition('position-1', 'trader-1', onShared);
    await flush();
    expect(onShared).not.toHaveBeenCalled();
  });

  it('does not count a share sheet that throws', async () => {
    const onShared = jest.fn();
    openShare.mockRejectedValueOnce(new Error('share failed'));

    shareSocialProfile('trader-1', onShared);
    await flush();

    expect(onShared).not.toHaveBeenCalled();
  });
});

const tradeRequest: SocialOgImageRequest = {
  kind: 'trade',
  traderId: 'trader-1',
  positionId: 'position-1',
  trade: {
    handle: '@trader1',
    market: 'BTC',
    side: 'Long',
    status: 'open',
    pnlUsd: 10,
    pnlPct: 1,
    entryPrice: 100,
    series: [100, 110],
    showDollar: true,
  },
};

describe('resolveSocialShareImageUrl', () => {
  beforeEach(() => {
    mockCreateSocialOgImage.mockReset();
  });

  it('returns the rendered card url', async () => {
    mockCreateSocialOgImage.mockResolvedValueOnce(GENERATED_CARD_URL);

    await expect(
      resolveSocialShareImageUrl(async () => tradeRequest),
    ).resolves.toBe(GENERATED_CARD_URL);
    expect(mockCreateSocialOgImage).toHaveBeenCalledWith(
      tradeRequest,
      expect.any(AbortSignal),
    );
  });

  it('asks for the generic card when the screen cannot fill a card', async () => {
    mockCreateSocialOgImage.mockResolvedValueOnce(GENERATED_CARD_URL);

    await resolveSocialShareImageUrl(async () => undefined);

    expect(mockCreateSocialOgImage).toHaveBeenCalledWith(
      { kind: 'generic' },
      expect.any(AbortSignal),
    );
  });

  it('returns the default card when building or rendering fails', async () => {
    await expect(
      resolveSocialShareImageUrl(async () => {
        throw new Error('no prices');
      }),
    ).resolves.toBe(DEFAULT_CARD_URL);

    mockCreateSocialOgImage.mockRejectedValueOnce(new Error('401'));
    await expect(
      resolveSocialShareImageUrl(async () => tradeRequest),
    ).resolves.toBe(DEFAULT_CARD_URL);
  });

  it('returns the default card and aborts the request after the timeout', async () => {
    jest.useFakeTimers();
    let requestSignal: AbortSignal | undefined;
    mockCreateSocialOgImage.mockImplementationOnce(
      (_request: SocialOgImageRequest, signal: AbortSignal) => {
        requestSignal = signal;
        return new Promise(() => undefined);
      },
    );

    const pending = resolveSocialShareImageUrl(
      async () => tradeRequest,
      undefined,
      50,
    );
    await jest.advanceTimersByTimeAsync(50);

    await expect(pending).resolves.toBe(DEFAULT_CARD_URL);
    expect(requestSignal?.aborted).toBe(true);
    jest.useRealTimers();
  });

  it('skips the POST when chart data arrives after the six-second share wait', async () => {
    jest.useFakeTimers();
    try {
      const chart = createDeferredPromise<SocialOgImageRequest>();
      const pending = resolveSocialShareImageUrl(async () => chart.promise);

      await jest.advanceTimersByTimeAsync(6000);
      await expect(pending).resolves.toBe(DEFAULT_CARD_URL);
      chart.resolve(tradeRequest);
      await jest.advanceTimersByTimeAsync(0);

      expect(mockCreateSocialOgImage).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('share with a generated card', () => {
  const openShare = Share.open as jest.Mock;
  const originalOs = Platform.OS;

  afterEach(() => {
    jest.replaceProperty(Platform, 'OS', originalOs);
  });

  beforeEach(() => {
    openShare.mockReset();
    openShare.mockResolvedValue({ success: true, message: 'shared' });
    mockCreateBranchUniversalObject.mockReset();
    mockCreateSocialOgImage.mockReset();
  });

  it('puts the rendered card and preview copy on the Branch short link', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockCreateSocialOgImage.mockResolvedValueOnce(GENERATED_CARD_URL);
    const { generateShortUrl } = mockShortLink(shortUrl);
    const buildRequest = jest.fn(async () => tradeRequest);
    const preview = {
      title: "trader1's BTC trade",
      description: 'trader1 is trading BTC',
      imageUrl: SOCIAL_SHARE_OPEN_GRAPH_IMAGE_URL,
    };

    shareSocialTraderPosition(
      'position-1',
      'trader-1',
      undefined,
      preview,
      buildRequest,
    );
    await flush();

    expect(buildRequest).toHaveBeenCalledTimes(1);
    expect(mockCreateBranchUniversalObject).toHaveBeenCalledWith(
      'social/profile/position?positionId=position-1&traderId=trader-1',
      expect.objectContaining({
        title: preview.title,
        contentDescription: preview.description,
        contentImageUrl: GENERATED_CARD_URL,
      }),
    );
    expect(generateShortUrl).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        $deeplink_path:
          'social/profile/position?positionId=position-1&traderId=trader-1',
        $custom_meta_tags: JSON.stringify({
          'twitter:image': GENERATED_CARD_URL,
          'twitter:image:src': GENERATED_CARD_URL,
        }),
      }),
    );
    expect(openShare).toHaveBeenCalledWith({
      message: sharedShortUrl,
      failOnCancel: false,
    });
  });

  it('puts the sharer promo code on the card and as ref on the short link', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockResolveSocialSharePromoCode.mockResolvedValueOnce('8F3A21');
    mockCreateSocialOgImage.mockResolvedValueOnce(GENERATED_CARD_URL);
    const { generateShortUrl } = mockShortLink(shortUrl);
    const buildRequest = jest.fn(async () => tradeRequest);

    shareSocialTraderPosition(
      'position-1',
      'trader-1',
      undefined,
      { title: 'title', description: 'description' },
      buildRequest,
    );
    await flush();

    const deeplinkPath =
      'social/profile/position?positionId=position-1&traderId=trader-1&ref=8F3A21';
    expect(buildRequest).toHaveBeenCalledWith({ promoCode: '8F3A21' });
    expect(mockCreateBranchUniversalObject).toHaveBeenCalledWith(
      deeplinkPath,
      expect.anything(),
    );
    expect(generateShortUrl).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ $deeplink_path: deeplinkPath }),
    );
    expect(openShare).toHaveBeenCalledWith({
      message: sharedShortUrl,
      failOnCancel: false,
    });
  });

  it('adds ref to the canonical link when Branch fails', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockResolveSocialSharePromoCode.mockResolvedValueOnce('8F3A21');
    mockCreateBranchUniversalObject.mockRejectedValueOnce(new Error('down'));

    shareSocialProfile('trader-1', undefined, profilePreview);
    await flush();

    expect(openShare).toHaveBeenCalledWith({
      message: `${PROFILE_URL}&ref=8F3A21&share=1`,
      failOnCancel: false,
    });
  });

  it('shares without ref and builds the card without a code when the sharer has none', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockCreateSocialOgImage.mockResolvedValueOnce(GENERATED_CARD_URL);
    mockShortLink(shortUrl);
    const buildRequest = jest.fn(async () => tradeRequest);

    shareSocialProfile('trader-1', undefined, profilePreview, buildRequest);
    await flush();

    expect(buildRequest).toHaveBeenCalledWith({ promoCode: undefined });
    expect(mockCreateBranchUniversalObject).toHaveBeenCalledWith(
      'social/profile?traderId=trader-1',
      expect.anything(),
    );
  });

  it('keeps the brand image when no card builder is passed', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    mockShortLink(shortUrl);

    shareSocialProfile('trader-1', undefined, profilePreview);
    await flush();

    expect(mockCreateSocialOgImage).not.toHaveBeenCalled();
    expect(mockCreateBranchUniversalObject).toHaveBeenCalledWith(
      'social/profile?traderId=trader-1',
      expect.objectContaining({ contentImageUrl: profilePreview.imageUrl }),
    );
    expect(openShare).toHaveBeenCalledWith({
      message: sharedShortUrl,
      failOnCancel: false,
    });
  });

  it('aborts an older card request when the user shares again', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    let firstSignal: AbortSignal | undefined;
    mockCreateSocialOgImage
      .mockImplementationOnce(
        (_request: SocialOgImageRequest, signal: AbortSignal) => {
          firstSignal = signal;
          return new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () =>
              reject(new Error('Cancelled')),
            );
          });
        },
      )
      .mockResolvedValueOnce(GENERATED_CARD_URL);
    mockShortLink(shortUrl);

    shareSocialProfile('trader-1', undefined, profilePreview, async () => ({
      kind: 'generic',
    }));
    await flush();
    shareSocialProfile('trader-2', undefined, profilePreview, async () => ({
      kind: 'generic',
    }));
    await flush();

    expect(firstSignal?.aborted).toBe(true);
    expect(openShare).toHaveBeenCalledTimes(1);
    expect(mockCreateBranchUniversalObject).toHaveBeenCalledTimes(1);
    expect(mockCreateBranchUniversalObject).toHaveBeenCalledWith(
      'social/profile?traderId=trader-2',
      expect.objectContaining({ contentImageUrl: GENERATED_CARD_URL }),
    );
    expect(openShare).toHaveBeenCalledWith({
      message: sharedShortUrl,
      failOnCancel: false,
    });
  });
});
