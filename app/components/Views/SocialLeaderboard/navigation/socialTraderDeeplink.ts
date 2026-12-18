import Clipboard from '@react-native-clipboard/clipboard';
import { Platform } from 'react-native';
import branch from 'react-native-branch';
import Share from 'react-native-share';
import { ACTIONS, PROTOCOLS } from '../../../../constants/deeplinks';
import AppConstants from '../../../../core/AppConstants';
import {
  SOCIAL_POST_SUBPATH,
  SOCIAL_PROFILE_POSITION_SUBPATH,
  SOCIAL_PROFILE_SUBPATH,
} from '../../../../core/DeeplinkManager/util/deeplinks/socialDeeplinkPath';
import {
  createSocialOgImage,
  getSocialScope,
  type SocialOgImageRequest,
} from '#app/core/Social';
import {
  resolveSocialSharePromoCode,
  withSocialSharePromoCode,
} from './socialSharePromoCode';
import {
  SOCIAL_SHARE_OPEN_GRAPH_IMAGE_URL,
  type SocialLinkOpenGraph,
} from './socialShareOpenGraph';

const SHORT_LINK_TIMEOUT_MS = 8000;
const OG_IMAGE_TIMEOUT_MS = 6000;
const PROFILE_DEEPLINK_PATH = `${ACTIONS.SOCIAL}/${SOCIAL_PROFILE_SUBPATH}`;
const POSITION_DEEPLINK_PATH = `${ACTIONS.SOCIAL}/${SOCIAL_PROFILE_POSITION_SUBPATH}`;
const POST_DEEPLINK_PATH = `${ACTIONS.SOCIAL}/${SOCIAL_POST_SUBPATH}`;
type SocialShareLinkMode = 'long' | 'branch-short';

/**
 * Branch short links, with the preview set through the SDK. Switch back to
 * `long` (preview data in the query string) if short links lose the
 * per-link image again.
 */
// Asserted, not annotated: an annotated `const` narrows to one literal, and
// tsc then rejects the comparison with the other mode as having no overlap.
export const SOCIAL_SHARE_LINK_MODE = 'branch-short' as SocialShareLinkMode;

/**
 * A later share replaces an in-flight one. An older card or link result must
 * not open a sheet after the user has already asked for something else.
 */
let shareGeneration = 0;
let activeShareAbort: AbortController | undefined;

/** Share-time values the card body gets from the share flow, not the screen. */
export interface SocialShareCardContext {
  /** The sharer's referral code. Absent when they have none. */
  promoCode?: string;
}

/**
 * Builds the card body only once the user has tapped share. Resolve to
 * `undefined` when the screen lacks a required field; the generic card is
 * rendered instead.
 */
export type BuildSocialOgImageRequest = (
  context: SocialShareCardContext,
) => Promise<SocialOgImageRequest | undefined>;

/**
 * Universal link for a trader profile. The same URL opens the Social trader
 * profile.
 *
 * This is the navigation URL. Preview metadata is added later according to
 * `SOCIAL_SHARE_LINK_MODE`.
 */
export const buildSocialTraderDeeplink = (traderId: string): string => {
  const url = new URL(
    `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${PROFILE_DEEPLINK_PATH}`,
  );
  url.searchParams.set('traderId', traderId);
  return url.toString();
};

/** The link, in exactly one of `message` or `url`. */
export type SocialShareContent = { message: string } | { url: string };

/**
 * `react-native-share` hands iOS `message` and `url` as separate items, so
 * passing both shares the link twice. iOS gets `url`, which keeps the link
 * preview and still works with Copy. Android shares `message` as the text.
 */
const toShareContent = (
  sharedUrl: string,
  os: typeof Platform.OS,
): SocialShareContent =>
  os === 'ios' ? { url: sharedUrl } : { message: sharedUrl };

/**
 * Universal link for a trader position. The same URL opens the shared
 * position screen, with V1 chrome when the Social bundle experiment is on.
 */
export const buildSocialTraderPositionDeeplink = (
  positionId: string,
  traderId: string,
): string => {
  const url = new URL(
    `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${POSITION_DEEPLINK_PATH}`,
  );
  url.searchParams.set('positionId', positionId);
  url.searchParams.set('traderId', traderId);
  return url.toString();
};

/** Universal link for a post, keyed by its published comment ID. */
export const buildSocialPostDeeplink = (
  commentId: string,
  traderId: string,
): string => {
  const url = new URL(
    `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${POST_DEEPLINK_PATH}/${encodeURIComponent(commentId)}`,
  );
  url.searchParams.set('traderId', traderId);
  return url.toString();
};

/**
 * Share payload for a trader profile. iOS shares the URL as `url`; Android
 * shares it as the message text.
 */
export const buildSocialTraderShareContent = (
  traderId: string,
  os: typeof Platform.OS = Platform.OS,
): SocialShareContent =>
  toShareContent(buildSocialTraderDeeplink(traderId), os);

/**
 * Share payload for a trader position. Same iOS / Android split as a profile.
 */
export const buildSocialTraderPositionShareContent = (
  positionId: string,
  traderId: string,
  os: typeof Platform.OS = Platform.OS,
): SocialShareContent =>
  toShareContent(buildSocialTraderPositionDeeplink(positionId, traderId), os);

/**
 * Adds preview metadata directly to a Branch long link. Branch maps
 * `$og_image_url` to both the Open Graph and Twitter image tags for these
 * links, while the explicit Twitter copy avoids account-level defaults.
 */
export const buildSocialLongShareUrl = (
  canonicalUrl: string,
  openGraph?: SocialLinkOpenGraph,
): string => {
  if (!openGraph) {
    return canonicalUrl;
  }

  const url = new URL(canonicalUrl);
  url.searchParams.set('$og_title', openGraph.title);
  url.searchParams.set('$og_description', openGraph.description);
  if (openGraph.imageUrl) {
    url.searchParams.set('$og_image_url', openGraph.imageUrl);
  }
  url.searchParams.set('$twitter_card', 'summary_large_image');
  url.searchParams.set('$twitter_title', openGraph.title);
  url.searchParams.set('$twitter_description', openGraph.description);
  return url.toString();
};

/** Query parameter marking a link as one the user shared from the app. */
export const SOCIAL_SHARE_MARKER_PARAM = 'share';

/**
 * Adds `share=1` to the link handed to the share sheet: the Branch short link
 * it got back, or the long / canonical link. It is never part of what is sent
 * to Branch, so the short link itself stays the same.
 */
export const withSocialShareMarker = (sharedUrl: string): string => {
  try {
    const url = new URL(sharedUrl);
    url.searchParams.set(SOCIAL_SHARE_MARKER_PARAM, '1');
    return url.toString();
  } catch {
    return sharedUrl;
  }
};

const isHttpsUrl = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length === 0) {
    return false;
  }
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

const withTimeout = <T>(work: Promise<T>, timeoutMs: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Branch short link timed out')),
      timeoutMs,
    );
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });

/**
 * Asks Branch for a short link whose preview uses the universal object's
 * title, description, and image. Those fields are what the SDK stores as
 * `$og_title`, `$og_description`, and `$og_image_url`.
 *
 * A short link is shorter than a URL with those fields in the query. It does
 * not prove the preview is authentic: the public Branch key can create other
 * links on the same domain. Callers fall back to `canonicalUrl` when Branch
 * returns nothing usable.
 */
export const createSocialBranchShortUrl = async (
  canonicalUrl: string,
  deeplinkPath: string,
  openGraph?: SocialLinkOpenGraph,
  timeoutMs: number = SHORT_LINK_TIMEOUT_MS,
): Promise<string> => {
  type CreatedObject = Awaited<
    ReturnType<typeof branch.createBranchUniversalObject>
  >;
  let universalObject: CreatedObject | undefined;
  // No `canonicalUrl` here and no `$fallback_url` / `$desktop_url` below:
  // given a web URL, Branch scrapes that page's meta tags for the preview, and
  // the plain `link.metamask.io` URL carries the account's default image,
  // which replaced the card set in `contentImageUrl` (`$og_image_url`).
  // Desktop clicks follow the dashboard's default desktop redirect instead.
  const universalObjectOptions = {
    locallyIndex: false,
    publiclyIndex: false,
    title: openGraph?.title,
    contentDescription: openGraph?.description,
    contentImageUrl: openGraph?.imageUrl,
  };
  const linkProperties = { feature: 'share', channel: 'social' };
  // These Branch link-data keys are not listed by the RN control-param type.
  // The dashboard defaults otherwise fill the Twitter tags. In particular,
  // `$twitter_image_url` did not override `twitter:image:src` in the generated
  // page, so use Branch's custom-meta-tag escape hatch for the image.
  const controlParams = {
    $deeplink_path: deeplinkPath,
    ...(openGraph
      ? {
          $twitter_card: 'summary_large_image',
          $twitter_title: openGraph.title,
          $twitter_description: openGraph.description,
          ...(openGraph.imageUrl
            ? {
                $custom_meta_tags: JSON.stringify({
                  'twitter:image': openGraph.imageUrl,
                  'twitter:image:src': openGraph.imageUrl,
                }),
              }
            : {}),
        }
      : {}),
  };
  const pending = (async () => {
    const created = await branch.createBranchUniversalObject(
      deeplinkPath,
      universalObjectOptions,
    );
    universalObject = created;
    const { url } = await created.generateShortUrl(
      linkProperties,
      controlParams as Parameters<CreatedObject['generateShortUrl']>[1],
    );
    return url;
  })();

  try {
    const shortUrl = await withTimeout(pending, timeoutMs);
    return isHttpsUrl(shortUrl) ? shortUrl : canonicalUrl;
  } catch {
    return canonicalUrl;
  } finally {
    pending
      .then(
        () => universalObject?.release(),
        () => universalObject?.release(),
      )
      .catch(() => undefined);
  }
};

/**
 * Whether the native sheet completed a share.
 *
 * React Native `Share.share` resolves with `sharedAction` on Android both when
 * the user shares and when they dismiss, so it cannot gate `post_shared`.
 * `react-native-share` with `failOnCancel: false` reports a real share as
 * `success: true` and a dismiss as `success: false` / `dismissedAction`.
 */
const didCompleteNativeShare = (result: {
  success?: boolean;
  dismissedAction?: boolean;
}): boolean => result.success === true && result.dismissedAction !== true;

const openShareSheet = (
  content: SocialShareContent,
  onShared?: () => void,
): void => {
  Share.open({
    ...content,
    failOnCancel: false,
  })
    .then((result) => {
      if (didCompleteNativeShare(result)) {
        onShared?.();
      }
    })
    .catch(() => undefined);
};

/**
 * Image URL for a share preview: a card rendered by `POST /api/v1/og-images`,
 * or the API's static default card when building or rendering the card
 * fails, times out, or is aborted. Never rejects.
 */
export const resolveSocialShareImageUrl = async (
  buildRequest: BuildSocialOgImageRequest,
  signal?: AbortSignal,
  timeoutMs: number = OG_IMAGE_TIMEOUT_MS,
  context: SocialShareCardContext = {},
): Promise<string> => {
  if (signal?.aborted) {
    return SOCIAL_SHARE_OPEN_GRAPH_IMAGE_URL;
  }
  const scope = getSocialScope();
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  try {
    const work = (async () => {
      const built = await buildRequest(context);
      if (controller.signal.aborted || scope !== getSocialScope()) {
        return SOCIAL_SHARE_OPEN_GRAPH_IMAGE_URL;
      }
      return createSocialOgImage(
        built ?? { kind: 'generic' },
        controller.signal,
      );
    })();
    // Bound the entire user wait, including building the chart. The client's
    // HTTP deadline is independent and includes bearer resolution.
    return await withTimeout(work, timeoutMs);
  } catch {
    controller.abort();
    return SOCIAL_SHARE_OPEN_GRAPH_IMAGE_URL;
  } finally {
    signal?.removeEventListener('abort', abort);
  }
};

/**
 * Branch `$deeplink_path` for a share: the canonical link's path and query
 * (`social/profile?traderId=…`). A short link has no query of its own, so
 * `rewriteBranchUri` reads the route's ids from here when the link opens.
 */
export const toSocialBranchDeeplinkPath = (canonicalUrl: string): string => {
  const url = new URL(canonicalUrl);
  return `${url.pathname.replace(/^\//, '')}${url.search}`;
};

const deliverSocialShareLink = async (
  routeUrl: string,
  openGraph: SocialLinkOpenGraph | undefined,
  onLinkReady: (url: string) => void,
  buildOgImageRequest?: BuildSocialOgImageRequest,
): Promise<boolean> => {
  const generation = ++shareGeneration;
  activeShareAbort?.abort();
  const controller = new AbortController();
  activeShareAbort = controller;
  const scope = getSocialScope();
  const isCurrent = () =>
    generation === shareGeneration && scope === getSocialScope();

  return (async () => {
    const promoCode = await resolveSocialSharePromoCode();
    if (!isCurrent()) {
      return false;
    }
    const canonicalUrl = withSocialSharePromoCode(routeUrl, promoCode);
    const deeplinkPath = toSocialBranchDeeplinkPath(canonicalUrl);
    let preview = openGraph;
    if (openGraph && buildOgImageRequest) {
      const imageUrl = await resolveSocialShareImageUrl(
        buildOgImageRequest,
        controller.signal,
        undefined,
        { promoCode },
      );
      if (!isCurrent()) {
        return false;
      }
      preview = { ...openGraph, imageUrl };
    }
    const sharedUrl = withSocialShareMarker(
      SOCIAL_SHARE_LINK_MODE === 'branch-short'
        ? await createSocialBranchShortUrl(canonicalUrl, deeplinkPath, preview)
        : buildSocialLongShareUrl(canonicalUrl, preview),
    );
    if (!isCurrent()) {
      return false;
    }
    onLinkReady(sharedUrl);
    return true;
  })().catch(() => false);
};

const shareLink = async (
  routeUrl: string,
  openGraph: SocialLinkOpenGraph | undefined,
  onShared?: () => void,
  buildOgImageRequest?: BuildSocialOgImageRequest,
): Promise<boolean> =>
  deliverSocialShareLink(
    routeUrl,
    openGraph,
    (url) => openShareSheet(toShareContent(url, Platform.OS), onShared),
    buildOgImageRequest,
  );

/**
 * Opens the native share sheet with the configured link type for the profile.
 * Pass `buildOgImageRequest` to use a server-rendered card as the preview
 * image instead of the brand image on `openGraph`.
 *
 * Resolves `true` once the native share sheet has been requested, or `false`
 * when the share ended without one (a newer share replaced it, or it failed).
 * Never rejects. Use it to show progress while the card renders and the link
 * is created.
 */
export const shareSocialProfile = (
  traderId: string,
  onShared?: () => void,
  openGraph?: SocialLinkOpenGraph,
  buildOgImageRequest?: BuildSocialOgImageRequest,
): Promise<boolean> =>
  shareLink(
    buildSocialTraderDeeplink(traderId),
    openGraph,
    onShared,
    buildOgImageRequest,
  );

/**
 * Opens the native share sheet with the configured link type for the position.
 * Pass `buildOgImageRequest` to use a server-rendered card as the preview
 * image instead of the brand image on `openGraph`.
 *
 * Resolves `true` once the native share sheet has been requested, or `false`
 * when the share ended without one. Never rejects. See {@link shareSocialProfile}.
 */
export const shareSocialTraderPosition = (
  positionId: string,
  traderId: string,
  onShared?: () => void,
  openGraph?: SocialLinkOpenGraph,
  buildOgImageRequest?: BuildSocialOgImageRequest,
): Promise<boolean> =>
  shareLink(
    buildSocialTraderPositionDeeplink(positionId, traderId),
    openGraph,
    onShared,
    buildOgImageRequest,
  );

/** Shares the single-post link using the same flow as position shares. */
export const shareSocialPost = async (
  commentId: string,
  traderId: string,
  onShared?: () => void,
  openGraph?: SocialLinkOpenGraph,
  buildOgImageRequest?: BuildSocialOgImageRequest,
): Promise<boolean> =>
  shareLink(
    buildSocialPostDeeplink(commentId, traderId),
    openGraph,
    onShared,
    buildOgImageRequest,
  );

/** Copies the same post link the native share sheet would receive. */
export const copySocialPostLink = async (
  commentId: string,
  traderId: string,
  openGraph?: SocialLinkOpenGraph,
  buildOgImageRequest?: BuildSocialOgImageRequest,
): Promise<boolean> =>
  deliverSocialShareLink(
    buildSocialPostDeeplink(commentId, traderId),
    openGraph,
    (url) => Clipboard.setString(url),
    buildOgImageRequest,
  );
