import { ContentfulClientApi, createClient } from 'contentful';
import axios, { AxiosError, AxiosHeaders } from 'axios';
// eslint-disable-next-line import-x/no-namespace
import * as DeviceInfoModule from 'react-native-device-info';
import {
  fetchCarouselSlidesFromContentful,
  getContentfulEnvironmentDetails,
  isActive,
} from './fetchCarouselSlidesFromContentful';
import { ACCESS_TOKEN, SPACE_ID } from './constants';
import { isProduction } from '../../../util/environment';

jest.mock('contentful', () => ({
  createClient: jest.fn(),
}));

jest.mock('./constants', () => ({
  ...jest.requireActual('./constants'),
  SPACE_ID: jest.fn().mockReturnValue('mockSpaceId'),
  ACCESS_TOKEN: jest.fn().mockReturnValue('mockAccessToken'),
}));

jest.mock('../../../util/environment', () => ({
  isProduction: jest.fn().mockReturnValue(true),
}));

describe('getContentfulEnvironmentDetails', () => {
  beforeEach(() => jest.clearAllMocks());

  const arrangeMocks = () => {
    const mockIsProduction = jest.mocked(isProduction).mockReturnValue(true);

    return {
      mockIsProduction,
    };
  };

  it('returns prod environment is using production', () => {
    arrangeMocks();

    const result = getContentfulEnvironmentDetails();
    expect(result).toStrictEqual({
      environment: 'master',
      domain: 'cdn.contentful.com',
      accessToken: ACCESS_TOKEN(),
      spaceId: SPACE_ID(),
    });
  });

  it('returns preview dev environment is not in production', () => {
    const mocks = arrangeMocks();
    mocks.mockIsProduction.mockReturnValue(false);

    const result = getContentfulEnvironmentDetails();
    expect(result).toStrictEqual({
      environment: 'dev',
      domain: 'preview.contentful.com',
      accessToken: ACCESS_TOKEN(),
      spaceId: SPACE_ID(),
    });
  });
});

describe('fetchCarouselSlidesFromContentful', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  const arrangeContentfulResponseItems = () => [
    {
      sys: { id: '1' },
      fields: {
        headline: 'Priority Slide Headline',
        teaser: 'Priority Slide Teaser',
        image: { sys: { id: 'image1' } },
        linkUrl: 'https://example.com/priority',
        undismissable: true,
        priorityPlacement: true,
      } as Record<string, unknown>,
    },
    {
      sys: { id: '2' },
      fields: {
        headline: 'Regular Slide Headline',
        teaser: 'Regular Slide Teaser',
        image: { sys: { id: 'image2' } },
        linkUrl: 'https://example.com/regular',
        undismissable: false,
        priorityPlacement: false,
      } as Record<string, unknown>,
    },
  ];

  const arrangeContentfulResponseAssets = () => [
    {
      sys: { id: 'image1' },
      fields: { file: { url: '//priority.image.url' } },
    },
    {
      sys: { id: 'image2' },
      fields: { file: { url: '//regular.image.url' } },
    },
  ];

  const arrangeContentfulResponse = (
    items = arrangeContentfulResponseItems(),
    assets = arrangeContentfulResponseAssets(),
  ) => ({
    items,
    includes: { Asset: assets },
  });

  type ContentfulRespoonse = ReturnType<typeof arrangeContentfulResponse>;

  const arrangeMocks = (
    mockContentfulResponse: ContentfulRespoonse | null = arrangeContentfulResponse(),
    mockContentfulAPIResponse: ContentfulRespoonse | null = arrangeContentfulResponse(),
  ) => {
    const mockContentfulClientGetEntries = jest
      .fn()
      .mockResolvedValue(mockContentfulResponse);
    const mockClient = {
      getEntries: mockContentfulClientGetEntries,
    };
    jest
      .mocked(createClient)
      .mockReturnValue(mockClient as unknown as ContentfulClientApi<undefined>);

    const mockFetch = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        new Blob([JSON.stringify(mockContentfulAPIResponse)], {
          type: 'application/json',
        }),
        { status: 200 },
      ),
    );

    const mockEnv = {
      SPACE_ID: jest.mocked(SPACE_ID).mockReturnValue('mockSpaceId'),
      ACCESS_TOKEN: jest
        .mocked(ACCESS_TOKEN)
        .mockReturnValue('mockAccessToken'),
    };

    const mockWarning = jest.spyOn(console, 'warn').mockReturnValue();

    return { mockContentfulClientGetEntries, mockFetch, mockEnv, mockWarning };
  };

  it('returns empty arrays if env variables are missing', async () => {
    const { mockEnv, mockWarning } = arrangeMocks();
    mockEnv.SPACE_ID.mockReturnValue(undefined);
    mockEnv.ACCESS_TOKEN.mockReturnValue(undefined);
    const result = await fetchCarouselSlidesFromContentful();

    expect(result).toEqual({ prioritySlides: [], regularSlides: [] });
    expect(mockWarning).toHaveBeenCalledWith(
      'Missing Contentful env variables: FEATURES_ANNOUNCEMENTS_SPACE_ID, FEATURES_ANNOUNCEMENTS_ACCESS_TOKEN.',
    );
  });

  it('fetches slides using the Contentful SDK', async () => {
    const { mockContentfulClientGetEntries, mockFetch } = arrangeMocks();
    await fetchCarouselSlidesFromContentful();
    expect(mockContentfulClientGetEntries).toHaveBeenCalled();
    expect(mockFetch).not.toHaveBeenCalled(); // Did not fallback to fetch call
  });

  it('falls back to direct fetch if Contentful SDK fails', async () => {
    const { mockContentfulClientGetEntries, mockFetch } = arrangeMocks(
      null,
      arrangeContentfulResponse(),
    );
    await fetchCarouselSlidesFromContentful();
    expect(mockContentfulClientGetEntries).toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalled(); // Fallback to fetch call
  });

  it('cancels the SDK transport and blocks subsequent retries', async () => {
    arrangeMocks();
    const controller = new AbortController();
    const send = jest.fn().mockImplementation(async (config) => {
      controller.abort();
      throw new axios.CanceledError('aborted', config);
    });
    const getAdapter = jest.spyOn(axios, 'getAdapter').mockReturnValue(send);
    try {
      await fetchCarouselSlidesFromContentful(controller.signal);
      const { adapter } = jest.mocked(createClient).mock.calls[0][0];
      const config = { headers: new AxiosHeaders() };

      await expect(adapter?.(config)).rejects.not.toHaveProperty('config');
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({ signal: controller.signal }),
      );

      await expect(adapter?.(config)).rejects.toThrow(
        'Carousel request cancelled',
      );
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      getAdapter.mockRestore();
    }
  });

  it('keeps the transport signal out of the SDK retry config during backoff', async () => {
    arrangeMocks();
    const controller = new AbortController();
    const send = jest.fn().mockImplementation(async (config) => {
      throw new AxiosError('Offline', 'ERR_NETWORK', config);
    });
    const getAdapter = jest.spyOn(axios, 'getAdapter').mockReturnValue(send);
    try {
      await fetchCarouselSlidesFromContentful(controller.signal);
      const { adapter } = jest.mocked(createClient).mock.calls[0][0];
      expect(adapter).toEqual(expect.any(Function));
      const failure = await axios
        .request({ url: '/entries', adapter })
        .catch((error) => error);

      expect(failure).toBeInstanceOf(AxiosError);
      expect(failure.config.url).toBe('/entries');
      controller.abort();

      // Contentful retries through Axios, which checks for cancellation
      // before calling the adapter. A leaked signal produces a retryable
      // CanceledError with a config instead of the adapter's plain error.
      const retry = axios.request(failure.config);
      await expect(retry).rejects.toThrow('Carousel request cancelled');
      await expect(retry).rejects.not.toHaveProperty('config');
      expect(failure.config.signal).toBeUndefined();
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      getAdapter.mockRestore();
    }
  });

  it('skips the fallback when the carousel unmounts during the SDK request', async () => {
    const { mockContentfulClientGetEntries, mockFetch } = arrangeMocks();
    const controller = new AbortController();
    mockContentfulClientGetEntries.mockRejectedValueOnce(new Error('Offline'));

    const pending = fetchCarouselSlidesFromContentful(controller.signal);
    controller.abort();

    expect(mockContentfulClientGetEntries).toHaveBeenCalledTimes(1);
    await expect(pending).resolves.toEqual({
      prioritySlides: [],
      regularSlides: [],
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('passes the carousel signal to an active fallback request', async () => {
    const { mockContentfulClientGetEntries, mockFetch } = arrangeMocks();
    const { signal } = new AbortController();
    mockContentfulClientGetEntries.mockRejectedValueOnce(new Error('Offline'));

    await fetchCarouselSlidesFromContentful(signal);

    expect(mockFetch).toHaveBeenCalledWith(expect.any(String), { signal });
  });

  it('returns empty arrays if both SDK and fetch fail', async () => {
    const { mockContentfulClientGetEntries, mockFetch } = arrangeMocks(
      null,
      null,
    );
    const result = await fetchCarouselSlidesFromContentful();
    expect(mockContentfulClientGetEntries).toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalled();
    expect(result).toStrictEqual({ prioritySlides: [], regularSlides: [] });
  });

  it('correctly maps priority slides and regular slides', async () => {
    const { mockContentfulClientGetEntries } = arrangeMocks();

    const result = await fetchCarouselSlidesFromContentful();

    expect(mockContentfulClientGetEntries).toHaveBeenCalled();
    expect(result.prioritySlides).toHaveLength(1);
    expect(result.prioritySlides[0]).toMatchObject({
      id: 'contentful-1',
      title: 'Priority Slide Headline',
      description: 'Priority Slide Teaser',
      navigation: { type: 'url', href: 'https://example.com/priority' },
      image: 'https://priority.image.url',
      undismissable: true,
    });

    expect(result.regularSlides).toHaveLength(1);
    expect(result.regularSlides[0]).toMatchObject({
      id: 'contentful-2',
      title: 'Regular Slide Headline',
      description: 'Regular Slide Teaser',
      navigation: { type: 'url', href: 'https://example.com/regular' },
      image: 'https://regular.image.url',
      undismissable: false,
    });
  });

  describe('version number bounds', () => {
    // current version is 7.56.0
    const minimumVersionSchema = [
      {
        testName: 'shows banner if minimum version number not added',
        minimumVersion: undefined,
        length: 1,
      },
      {
        testName: 'shows banner if current version matches > version number',
        minimumVersion: '7.55.0',
        length: 1,
      },
      {
        testName:
          'does not show banner if current version matches === version number',
        minimumVersion: '7.56.0',
        length: 0,
      },
      {
        testName:
          'does not show banner if current version matches < version number ',
        minimumVersion: '7.57.0',
        length: 0,
      },
      {
        testName: 'does not show banner if provided a malformed version number',
        minimumVersion: 'malformed version number',
        length: 0,
      },
    ];

    it.each(minimumVersionSchema)(
      'minimum version test - $testName',
      async ({ minimumVersion, length }) => {
        jest.spyOn(DeviceInfoModule, 'getVersion').mockReturnValue('7.56.0');
        const response = arrangeContentfulResponse();
        response.items[0].fields.mobileMinimumVersionNumber = minimumVersion;
        response.items[1].fields.mobileMinimumVersionNumber = minimumVersion;
        const { mockContentfulClientGetEntries } = arrangeMocks(response);

        const result = await fetchCarouselSlidesFromContentful();

        expect(mockContentfulClientGetEntries).toHaveBeenCalled();
        expect(result.prioritySlides).toHaveLength(length);
        expect(result.regularSlides).toHaveLength(length);
      },
    );

    const maximumVersionSchema = [
      {
        testName: 'shows banner if maximum version number not added',
        maximumVersion: undefined,
        length: 1,
      },
      {
        testName: 'shows banner if current version matches < version number',
        maximumVersion: '7.57.0',
        length: 1,
      },
      {
        testName:
          'does not shows banner if current version matches === version number',
        maximumVersion: '7.56.0',
        length: 0,
      },
      {
        testName:
          'does not show banner if current version matches < version number ',
        maximumVersion: '7.55.0',
        length: 0,
      },
      {
        testName: 'does not show banner if provided a malformed version number',
        maximumVersion: 'malformed version number',
        length: 0,
      },
    ];

    it.each(maximumVersionSchema)(
      'maximum version test - $testName',
      async ({ maximumVersion, length }) => {
        jest.spyOn(DeviceInfoModule, 'getVersion').mockReturnValue('7.56.0');
        const response = arrangeContentfulResponse();
        response.items[0].fields.mobileMaximumVersionNumber = maximumVersion;
        response.items[1].fields.mobileMaximumVersionNumber = maximumVersion;
        const { mockContentfulClientGetEntries } = arrangeMocks(response);

        const result = await fetchCarouselSlidesFromContentful();

        expect(mockContentfulClientGetEntries).toHaveBeenCalled();
        expect(result.prioritySlides).toHaveLength(length);
        expect(result.regularSlides).toHaveLength(length);
      },
    );

    const minMaxVersionSchema = [
      {
        testName:
          'shows banner when version is within both bounds (min < current < max)',
        minimumVersion: '7.55.0',
        maximumVersion: '7.57.0',
        length: 1,
      },
      {
        testName: 'does not show banner if equal to bounds',
        minimumVersion: '7.56.0',
        maximumVersion: '7.56.0',
        length: 0,
      },
      {
        testName: 'does not show banner when version is below minimum bound',
        minimumVersion: '7.57.0',
        maximumVersion: '7.58.0',
        length: 0,
      },
      {
        testName: 'does not show banner when version is above maximum bound',
        minimumVersion: '7.54.0',
        maximumVersion: '7.55.0',
        length: 0,
      },
      {
        testName: 'shows banner when both bounds are undefined',
        minimumVersion: undefined,
        maximumVersion: undefined,
        length: 1,
      },
      {
        testName:
          'shows banner when only minimum is defined and version is above it',
        minimumVersion: '7.55.0',
        maximumVersion: undefined,
        length: 1,
      },
      {
        testName:
          'shows banner when only maximum is defined and version is below it',
        minimumVersion: undefined,
        maximumVersion: '7.57.0',
        length: 1,
      },
      {
        testName:
          'does not show banner when minimum is malformed but maximum is valid and exclusive',
        minimumVersion: 'malformed',
        maximumVersion: '7.56.0',
        length: 0,
      },
      {
        testName:
          'does not show banner when maximum is malformed but minimum excludes current version',
        minimumVersion: '7.57.0',
        maximumVersion: 'malformed',
        length: 0,
      },
    ];

    it.each(minMaxVersionSchema)(
      'min & max version bounds test - $testName',
      async ({ minimumVersion, maximumVersion, length }) => {
        jest.spyOn(DeviceInfoModule, 'getVersion').mockReturnValue('7.56.0');
        const response = arrangeContentfulResponse();
        response.items[0].fields.mobileMinimumVersionNumber = minimumVersion;
        response.items[0].fields.mobileMaximumVersionNumber = maximumVersion;
        response.items[1].fields.mobileMinimumVersionNumber = minimumVersion;
        response.items[1].fields.mobileMaximumVersionNumber = maximumVersion;
        const { mockContentfulClientGetEntries } = arrangeMocks(response);
        const result = await fetchCarouselSlidesFromContentful();
        expect(mockContentfulClientGetEntries).toHaveBeenCalled();
        expect(result.prioritySlides).toHaveLength(length);
        expect(result.regularSlides).toHaveLength(length);
      },
    );
  });
});

describe('isActive', () => {
  const testMatrix = [
    {
      description: 'returns true if slide is active',
      slide: { startDate: '2023-01-01', endDate: '2023-12-31' },
      now: new Date('2023-06-01'),
      expected: true,
    },
    {
      description: 'returns false if slide is not active (before start date)',
      slide: { startDate: '2023-01-01', endDate: '2023-12-31' },
      now: new Date('2022-12-31'),
      expected: false,
    },
    {
      description: 'returns false if slide is not active (after end date)',
      slide: { startDate: '2023-01-01', endDate: '2023-12-31' },
      now: new Date('2024-01-01'),
      expected: false,
    },
    {
      description: 'returns true if no start or end date is provided',
      slide: {},
      now: new Date(),
      expected: true,
    },
  ];

  it.each(testMatrix)('$description', ({ slide, now, expected }) => {
    expect(isActive(slide, now)).toBe(expected);
  });
});
