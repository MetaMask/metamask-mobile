import { createClient, type EntrySkeletonType } from 'contentful';
import axios from 'axios';
import compareVersions from 'compare-versions';
import { getVersion } from 'react-native-device-info';
import { isProduction } from '../../../util/environment';
import { CarouselSlide } from './types';
import { ACCESS_TOKEN, SPACE_ID } from './constants';

export interface ContentfulCarouselSlideFields {
  headline: string;
  teaser: string;
  image: string;
  linkUrl: string;
  undismissable: boolean;
  startDate?: string;
  endDate?: string;
  priorityPlacement?: boolean;
  cardPlacement?: number | string;
  variableName?: string;
}

export type ContentfulSlideSkeleton =
  EntrySkeletonType<ContentfulCarouselSlideFields>;

export const getContentfulEnvironmentDetails = () => {
  const isProd = isProduction();

  // If production, show prod master content
  if (isProd) {
    return {
      environment: 'master',
      domain: 'cdn.contentful.com',
      accessToken: ACCESS_TOKEN(),
      spaceId: SPACE_ID(),
    };
  }

  // Default to preview dev content
  return {
    environment: 'dev',
    domain: 'preview.contentful.com',
    accessToken: ACCESS_TOKEN(),
    spaceId: SPACE_ID(),
  };
};

const CONTENT_TYPE = 'promotionalBanner';

interface ContentfulSysField {
  sys: { id: string };
}

export async function fetchCarouselSlidesFromContentful(
  signal?: AbortSignal,
): Promise<{
  prioritySlides: CarouselSlide[];
  regularSlides: CarouselSlide[];
}> {
  if (signal?.aborted) {
    return { prioritySlides: [], regularSlides: [] };
  }

  const { spaceId, accessToken, environment, domain } =
    getContentfulEnvironmentDetails();

  if (!spaceId || !accessToken) {
    console.warn(
      'Missing Contentful env variables: FEATURES_ANNOUNCEMENTS_SPACE_ID, FEATURES_ANNOUNCEMENTS_ACCESS_TOKEN.',
    );
    return { prioritySlides: [], regularSlides: [] };
  }

  // First try through the Contentful Client
  try {
    const contentfulClient = createClient({
      space: spaceId,
      accessToken,
      environment,
      host: domain,
      // Contentful exposes an Axios adapter, but no signal on getEntries.
      // Check every attempt, including retries scheduled before unmount.
      adapter: async (config) => {
        if (signal?.aborted) {
          throw new Error('Carousel request cancelled');
        }
        const send = axios.getAdapter(axios.defaults.adapter);
        try {
          return await send({ ...config, signal });
        } catch (error) {
          // Contentful retries even cancellations if the error carries an
          // Axios request config. Drop it only when this load was aborted.
          if (signal?.aborted) {
            throw new Error('Carousel request cancelled');
          }
          // Contentful reuses error.config after backoff. Keep the signal
          // transport-only so Axios cannot reject a queued retry before
          // it reaches the cancellation guard above.
          if (
            signal &&
            axios.isAxiosError(error) &&
            error.config?.signal === signal
          ) {
            error.config = config;
          }
          throw error;
        }
      },
    });

    const entries = await contentfulClient.getEntries({
      content_type: CONTENT_TYPE,
      'fields.showInMobile': true, // Only banners marked for mobile
    });
    const { prioritySlides, regularSlides } = mapContentfulEntriesToSlides(
      entries.items,
      entries.includes?.Asset ?? [],
    );
    return { prioritySlides, regularSlides };
  } catch (err) {
    if (signal?.aborted) {
      return { prioritySlides: [], regularSlides: [] };
    }
    // If the Contentful SDK fails, fall back to a direct fetch
    console.warn('Contentful SDK failed, falling back to direct fetch', err);
  }

  // Otherwise fallback to URL fetch
  try {
    const fallbackHost = `https://${domain}/spaces/${spaceId}/environments/${environment}/entries`;
    const url = new URL(fallbackHost);
    url.searchParams.set('access_token', accessToken);
    url.searchParams.set('content_type', CONTENT_TYPE);
    url.searchParams.set('fields.showInMobile', 'true');

    const response = await fetch(url.toString(), { signal });
    const json = await response.json();
    const { prioritySlides, regularSlides } = mapContentfulEntriesToSlides(
      json.items,
      json.includes?.Asset ?? [],
    );
    return { prioritySlides, regularSlides };
  } catch (fallbackError) {
    if (signal?.aborted) {
      return { prioritySlides: [], regularSlides: [] };
    }
    console.warn(
      '[fetchCarouselSlidesFromContentful] Fallback fetch failed, gracefully failing.',
      fallbackError,
    );
    return { prioritySlides: [], regularSlides: [] };
  }
}

function mapContentfulEntriesToSlides(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  items: any[],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  assets: any[],
): { prioritySlides: CarouselSlide[]; regularSlides: CarouselSlide[] } {
  if (!items || !Array.isArray(items)) {
    console.warn('[mapContentfulEntriesToSlides] Invalid items format:', items);
    return { prioritySlides: [], regularSlides: [] };
  }

  const resolveImage = (imageRef: ContentfulSysField) => {
    const asset = assets.find((a) => a.sys.id === imageRef?.sys?.id);
    const rawUrl = asset?.fields?.file?.url || '';
    return rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
  };

  const prioritySlides: CarouselSlide[] = [];
  const regularSlides: CarouselSlide[] = [];

  for (const entry of items) {
    const {
      headline,
      teaser,
      image,
      linkUrl,
      undismissable,
      startDate,
      endDate,
      priorityPlacement,
      cardPlacement,
      variableName,
      mobileMinimumVersionNumber,
      mobileMaximumVersionNumber,
      metadata,
    } = entry.fields;

    const slide: CarouselSlide = {
      id: `contentful-${entry.sys.id}`,
      title: headline,
      description: teaser,
      navigation: {
        type: 'url',
        href: linkUrl,
      },
      image: resolveImage(image as unknown as ContentfulSysField),
      undismissable: undismissable ?? false,
      testID: `carousel_slide_${entry.sys.id}`,
      testIDTitle: `carousel_slide_title_${entry.sys.id}`,
      testIDCloseButton: `carousel_slide_close_${entry.sys.id}`,
      startDate,
      endDate,
      cardPlacement,
      variableName,
      metadata,
    };

    if (!isValidMinimumVersion(mobileMinimumVersionNumber)) {
      continue;
    }

    if (!isValidMaximumVersion(mobileMaximumVersionNumber)) {
      continue;
    }

    if (priorityPlacement) {
      prioritySlides.push(slide);
    } else {
      regularSlides.push(slide);
    }
  }

  return { prioritySlides, regularSlides };
}

const hasMinRequiredVersion = (minRequiredVersion: string) => {
  if (!minRequiredVersion) return false;
  const currentVersion = getVersion();
  return compareVersions.compare(currentVersion, minRequiredVersion, '>');
};

const hasMaxRequiredVersion = (maxRequiredVersion: string) => {
  if (!maxRequiredVersion) return false;
  const currentVersion = getVersion();
  return compareVersions.compare(currentVersion, maxRequiredVersion, '<');
};

function isValidMinimumVersion(contentfulMinimumVersionNumber?: string) {
  // Field is not set, show by default
  if (!contentfulMinimumVersionNumber) {
    return true;
  }

  try {
    return hasMinRequiredVersion(contentfulMinimumVersionNumber);
  } catch {
    // Invalid mobile version number, not showing banner
    return false;
  }
}

function isValidMaximumVersion(contentfulMaximumVersionNumber?: string) {
  // Field is not set, show by default
  if (!contentfulMaximumVersionNumber) {
    return true;
  }

  try {
    return hasMaxRequiredVersion(contentfulMaximumVersionNumber);
  } catch {
    // Invalid mobile version number, not showing banner
    return false;
  }
}

export function isActive(
  slide: { startDate?: string; endDate?: string },
  now = new Date(),
): boolean {
  const start = slide.startDate ? new Date(slide.startDate) : null;
  const end = slide.endDate ? new Date(slide.endDate) : null;
  if (start && now < start) return false;
  if (end && now > end) return false;
  return true;
}
