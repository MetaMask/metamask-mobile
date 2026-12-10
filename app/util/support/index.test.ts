import { waitFor } from '@testing-library/react-native';
import { getVersion } from 'react-native-device-info';
import Engine from '../../core/Engine';
import Logger from '../Logger';
import Routes from '../../constants/navigation/Routes';
import { METAMASK_SUPPORT_URL } from '../../constants/urls';
import {
  selectCardActiveProviderId,
  selectCardHomeData,
  selectCardSupportRegion,
  selectCardProviderUserId,
  selectIsCardAuthenticated,
} from '../../selectors/cardController';
import { selectCardIntercomSupportEnabled } from '../../selectors/featureFlagController/card';
import {
  appendCardSupportParams,
  buildSupportUrl,
  confirmSupportConsent,
  getEnrichedSupportUrl,
  navigateToSupportConsent,
  redactCustomerServiceToken,
  rejectSupportConsent,
  SUPPORT_URL_PARAM_CUSTOMER_SERVICE_TOKEN,
  SUPPORT_URL_PARAM_VERSION,
} from './index';

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn(),
}));

jest.mock('../../core/Engine', () => ({
  context: {
    AuthenticationController: {
      getCustomerServiceToken: jest.fn(),
    },
  },
}));

jest.mock('../Logger', () => ({
  log: jest.fn(),
}));

jest.mock('../../selectors/cardController', () => ({
  selectCardActiveProviderId: jest.fn(),
  selectCardHomeData: jest.fn(),
  selectCardSupportRegion: jest.fn(),
  selectCardProviderUserId: jest.fn(),
  selectIsCardAuthenticated: jest.fn(),
}));

jest.mock('../../selectors/featureFlagController/card', () => ({
  selectCardIntercomSupportEnabled: jest.fn(),
}));

const mockSignedInToCard = (
  overrides: {
    flag?: boolean;
    authenticated?: boolean;
    region?: string | null;
    hasCard?: boolean;
  } = {},
) => {
  const {
    flag = true,
    authenticated = true,
    region = 'GB',
    hasCard = true,
  } = overrides;
  jest.mocked(selectIsCardAuthenticated).mockReturnValue(authenticated);
  jest.mocked(selectCardIntercomSupportEnabled).mockReturnValue(flag);
  jest.mocked(selectCardProviderUserId).mockReturnValue('cardholder-1');
  jest.mocked(selectCardActiveProviderId).mockReturnValue('baanx');
  jest.mocked(selectCardSupportRegion).mockReturnValue(region);
  jest
    .mocked(selectCardHomeData)
    .mockReturnValue(hasCard ? ({ card: { id: 'card-1' } } as never) : null);
};

const CARD_PARAMS =
  'provider_user_id=cardholder-1&provider_name=baanx&card_region=GB';

afterEach(() => {
  mockSignedInToCard({ authenticated: false });
});

const mockGetState = jest.fn();
jest.mock('../../core/redux', () => ({
  __esModule: true,
  default: {
    get store() {
      return { getState: mockGetState };
    },
  },
}));

const mockSecurityState = (
  shouldShowConsentSheet: boolean,
  dataSharingPreference: boolean | null,
) =>
  mockGetState.mockReturnValue({
    security: { shouldShowConsentSheet, dataSharingPreference },
  });

describe('appendCardSupportParams', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetState.mockReturnValue({});
  });

  it('appends provider_user_id, provider_name and card_region when signed in to Card', () => {
    mockSignedInToCard();

    expect(appendCardSupportParams(METAMASK_SUPPORT_URL)).toBe(
      `${METAMASK_SUPPORT_URL}&${CARD_PARAMS}`,
    );
  });

  it('omits card_region when the user has no card', () => {
    mockSignedInToCard({ hasCard: false });

    expect(appendCardSupportParams(METAMASK_SUPPORT_URL)).toBe(
      `${METAMASK_SUPPORT_URL}&provider_user_id=cardholder-1&provider_name=baanx`,
    );
  });

  it('omits card_region when the country is unknown', () => {
    mockSignedInToCard({ region: null });

    expect(appendCardSupportParams('https://support.example.com')).toBe(
      'https://support.example.com?provider_user_id=cardholder-1&provider_name=baanx',
    );
  });

  it('returns the URL unchanged when signed out of Card', () => {
    mockSignedInToCard({ authenticated: false });

    expect(appendCardSupportParams(METAMASK_SUPPORT_URL)).toBe(
      METAMASK_SUPPORT_URL,
    );
  });

  it('returns the URL unchanged when the Card Intercom support flag is off', () => {
    mockSignedInToCard({ flag: false });

    expect(appendCardSupportParams(METAMASK_SUPPORT_URL)).toBe(
      METAMASK_SUPPORT_URL,
    );
  });

  it('returns the URL unchanged when the store is not ready', () => {
    mockGetState.mockImplementationOnce(() => {
      throw new Error('store not ready');
    });
    mockSignedInToCard();

    expect(appendCardSupportParams(METAMASK_SUPPORT_URL)).toBe(
      METAMASK_SUPPORT_URL,
    );
  });
});

describe('buildSupportUrl', () => {
  beforeEach(() => {
    jest.mocked(getVersion).mockReturnValue('7.1.0');
  });

  it('appends the app version to the default support URL', () => {
    const result = buildSupportUrl();

    const url = new URL(result);
    expect(url.searchParams.get(SUPPORT_URL_PARAM_VERSION)).toBe('7.1.0');
  });

  it('appends the customer service token when provided', () => {
    const result = buildSupportUrl(METAMASK_SUPPORT_URL, 'jwt-token');

    const url = new URL(result);
    expect(url.searchParams.get(SUPPORT_URL_PARAM_CUSTOMER_SERVICE_TOKEN)).toBe(
      'jwt-token',
    );
  });

  it('omits the customer service token param when no token is provided', () => {
    const result = buildSupportUrl();

    const url = new URL(result);
    expect(url.searchParams.has(SUPPORT_URL_PARAM_CUSTOMER_SERVICE_TOKEN)).toBe(
      false,
    );
  });

  it('never appends a raw profile ID or metametrics ID', () => {
    const result = buildSupportUrl(METAMASK_SUPPORT_URL, 'jwt-token');

    const url = new URL(result);
    expect(url.searchParams.has('metamask_profile_id')).toBe(false);
    expect(url.searchParams.has('metamask_canonical_profile_id')).toBe(false);
    expect(url.searchParams.has('metamask_metametrics_id')).toBe(false);
  });

  it('appends params to a custom base URL preserving existing query params', () => {
    const result = buildSupportUrl(
      'https://support.metamask.com/?priority=vip',
    );

    const url = new URL(result);
    expect(url.searchParams.get('priority')).toBe('vip');
    expect(url.searchParams.get(SUPPORT_URL_PARAM_VERSION)).toBe('7.1.0');
  });
});

describe('redactCustomerServiceToken', () => {
  it('replaces the customer service token value with a placeholder', () => {
    const result = redactCustomerServiceToken(
      'https://support.metamask.com/?metamask_version=7.1.0&customer_service_token=jwt-token',
    );

    const url = new URL(result);
    expect(url.searchParams.get(SUPPORT_URL_PARAM_CUSTOMER_SERVICE_TOKEN)).toBe(
      '[REDACTED]',
    );
    expect(url.searchParams.get(SUPPORT_URL_PARAM_VERSION)).toBe('7.1.0');
  });

  it('leaves the URL unchanged when there is no customer service token', () => {
    const input = 'https://support.metamask.com/?metamask_version=7.1.0';

    const result = redactCustomerServiceToken(input);

    expect(result).toBe(input);
  });
});

describe('getEnrichedSupportUrl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getVersion).mockReturnValue('7.1.0');
  });

  it('returns a URL with the customer service token on success', async () => {
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');

    const result = await getEnrichedSupportUrl();

    const url = new URL(result);
    expect(url.searchParams.get(SUPPORT_URL_PARAM_CUSTOMER_SERVICE_TOKEN)).toBe(
      'jwt-token',
    );
  });

  it('returns the plain support URL when the token request fails', async () => {
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockRejectedValue(new Error('locked'));

    const result = await getEnrichedSupportUrl();

    const url = new URL(result);
    expect(url.searchParams.has(SUPPORT_URL_PARAM_CUSTOMER_SERVICE_TOKEN)).toBe(
      false,
    );
    expect(url.searchParams.get(SUPPORT_URL_PARAM_VERSION)).toBe('7.1.0');
  });

  it('fetches a new token on every call instead of caching it', async () => {
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');

    await getEnrichedSupportUrl();
    await getEnrichedSupportUrl();

    expect(
      Engine.context.AuthenticationController.getCustomerServiceToken,
    ).toHaveBeenCalledTimes(2);
  });

  it('logs a redacted URL and never logs the raw customer service token', async () => {
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');

    await getEnrichedSupportUrl();

    const loggedArgs = jest.mocked(Logger.log).mock.calls.flat();
    expect(loggedArgs.some((arg) => String(arg).includes('jwt-token'))).toBe(
      false,
    );
    const loggedUrl = loggedArgs.find(
      (arg) => typeof arg === 'string' && arg.startsWith('https://'),
    ) as string;
    expect(
      new URL(loggedUrl).searchParams.get(
        SUPPORT_URL_PARAM_CUSTOMER_SERVICE_TOKEN,
      ),
    ).toBe('[REDACTED]');
  });
});

describe('confirmSupportConsent', () => {
  const mockOpen = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getVersion).mockReturnValue('7.1.0');
  });

  it('opens the enriched support URL', async () => {
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');

    await confirmSupportConsent(mockOpen, METAMASK_SUPPORT_URL);

    expect(mockOpen).toHaveBeenCalledWith(
      expect.stringContaining('customer_service_token=jwt-token'),
    );
  });

  it('appends the card params once when signed in to Card', async () => {
    mockSignedInToCard();
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');

    await confirmSupportConsent(mockOpen);

    const params = new URL(mockOpen.mock.calls[0][0] as string).searchParams;
    expect(params.getAll('provider_user_id')).toStrictEqual(['cardholder-1']);
    expect(params.getAll('provider_name')).toStrictEqual(['baanx']);
    expect(params.getAll('card_region')).toStrictEqual(['GB']);
    expect(params.get(SUPPORT_URL_PARAM_CUSTOMER_SERVICE_TOKEN)).toBe(
      'jwt-token',
    );
  });

  it('adds no card params when signed out of Card', async () => {
    mockSignedInToCard({ authenticated: false });
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');

    await confirmSupportConsent(mockOpen);

    const params = new URL(mockOpen.mock.calls[0][0] as string).searchParams;
    expect(params.has('provider_user_id')).toBe(false);
    expect(params.has('card_region')).toBe(false);
  });

  it('logs and swallows errors thrown by the opener', async () => {
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');
    mockOpen.mockRejectedValueOnce(new Error('failed to open'));

    await expect(
      confirmSupportConsent(mockOpen, METAMASK_SUPPORT_URL),
    ).resolves.toBeUndefined();

    expect(Logger.log).toHaveBeenCalledWith(
      '[SupportConsent] Failed to open support URL',
      expect.any(Error),
    );
  });

  it('fires onOpenSupport once the opener resolves', async () => {
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');
    const mockOnOpenSupport = jest.fn();

    await confirmSupportConsent(
      mockOpen,
      METAMASK_SUPPORT_URL,
      mockOnOpenSupport,
    );

    expect(mockOnOpenSupport).toHaveBeenCalledTimes(1);
  });

  // Analytics should reflect a URL that actually opened, not merely a
  // confirm tap that could still fail (e.g. no browser available).
  it('does not fire onOpenSupport when the opener throws', async () => {
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');
    mockOpen.mockRejectedValueOnce(new Error('failed to open'));
    const mockOnOpenSupport = jest.fn();

    await confirmSupportConsent(
      mockOpen,
      METAMASK_SUPPORT_URL,
      mockOnOpenSupport,
    );

    expect(mockOnOpenSupport).not.toHaveBeenCalled();
  });
});

describe('rejectSupportConsent', () => {
  const mockOpen = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens the raw base URL with no device details', async () => {
    await rejectSupportConsent(mockOpen, METAMASK_SUPPORT_URL);

    const openedUrl = mockOpen.mock.calls[0][0] as string;
    expect(openedUrl).toBe(METAMASK_SUPPORT_URL);
    const params = new URL(openedUrl).searchParams;
    expect(params.has(SUPPORT_URL_PARAM_CUSTOMER_SERVICE_TOKEN)).toBe(false);
    expect(params.has(SUPPORT_URL_PARAM_VERSION)).toBe(false);
  });

  it('appends only the card params when signed in to Card', async () => {
    mockSignedInToCard();

    await rejectSupportConsent(mockOpen);

    const openedUrl = mockOpen.mock.calls[0][0] as string;
    expect(openedUrl).toBe(`${METAMASK_SUPPORT_URL}&${CARD_PARAMS}`);
    expect(new URL(openedUrl).searchParams.has(SUPPORT_URL_PARAM_VERSION)).toBe(
      false,
    );
  });

  it('adds no card params when signed out of Card', async () => {
    mockSignedInToCard({ authenticated: false });

    await rejectSupportConsent(mockOpen);

    expect(mockOpen).toHaveBeenCalledWith(METAMASK_SUPPORT_URL);
  });

  it('logs and swallows errors thrown by the opener', async () => {
    mockOpen.mockRejectedValueOnce(new Error('failed to open'));

    await expect(
      rejectSupportConsent(mockOpen, METAMASK_SUPPORT_URL),
    ).resolves.toBeUndefined();

    expect(Logger.log).toHaveBeenCalledWith(
      '[SupportConsent] Failed to open support URL',
      expect.any(Error),
    );
  });

  it('fires onOpenSupport once the opener resolves', async () => {
    const mockOnOpenSupport = jest.fn();

    await rejectSupportConsent(
      mockOpen,
      METAMASK_SUPPORT_URL,
      mockOnOpenSupport,
    );

    expect(mockOnOpenSupport).toHaveBeenCalledTimes(1);
  });

  // Analytics should reflect a URL that actually opened, not merely a
  // reject tap that could still fail (e.g. no browser available).
  it('does not fire onOpenSupport when the opener throws', async () => {
    mockOpen.mockRejectedValueOnce(new Error('failed to open'));
    const mockOnOpenSupport = jest.fn();

    await rejectSupportConsent(
      mockOpen,
      METAMASK_SUPPORT_URL,
      mockOnOpenSupport,
    );

    expect(mockOnOpenSupport).not.toHaveBeenCalled();
  });
});

describe('navigateToSupportConsent', () => {
  const mockNavigate = jest.fn();
  const mockNavigation: Parameters<typeof navigateToSupportConsent>[0] = {
    navigate: mockNavigate,
  };
  const mockOpen = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getVersion).mockReturnValue('7.1.0');
    mockSecurityState(true, null);
  });

  it('navigates to the consent sheet with an onConfirm and onReject handler', () => {
    navigateToSupportConsent(mockNavigation, mockOpen, METAMASK_SUPPORT_URL);

    expect(mockNavigate).toHaveBeenCalledWith(Routes.MODAL.ROOT_MODAL_FLOW, {
      screen: Routes.MODAL.SUPPORT_CONSENT_SHEET,
      params: {
        onConfirm: expect.any(Function),
        onReject: expect.any(Function),
      },
    });
  });

  it('opens the enriched support URL when onConfirm runs', async () => {
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');

    navigateToSupportConsent(mockNavigation, mockOpen, METAMASK_SUPPORT_URL);
    const { onConfirm } = mockNavigate.mock.calls[0][1].params;
    await onConfirm();

    expect(mockOpen).toHaveBeenCalledWith(
      expect.stringContaining('customer_service_token=jwt-token'),
    );
  });

  it('opens the raw base URL with no device details when onReject runs', () => {
    navigateToSupportConsent(mockNavigation, mockOpen, METAMASK_SUPPORT_URL);
    const { onReject } = mockNavigate.mock.calls[0][1].params;
    onReject();

    const openedUrl = mockOpen.mock.calls[0][0] as string;
    expect(openedUrl).toBe(METAMASK_SUPPORT_URL);
    const params = new URL(openedUrl).searchParams;
    expect(params.has(SUPPORT_URL_PARAM_CUSTOMER_SERVICE_TOKEN)).toBe(false);
    expect(params.has(SUPPORT_URL_PARAM_VERSION)).toBe(false);
  });

  it('fires onOpenSupport and opens the enriched URL when onConfirm runs', async () => {
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');
    const mockOnOpenSupport = jest.fn();

    navigateToSupportConsent(
      mockNavigation,
      mockOpen,
      METAMASK_SUPPORT_URL,
      mockOnOpenSupport,
    );
    const { onConfirm } = mockNavigate.mock.calls[0][1].params;
    await onConfirm();

    expect(mockOnOpenSupport).toHaveBeenCalledTimes(1);
    expect(mockOpen).toHaveBeenCalledWith(
      expect.stringContaining('customer_service_token=jwt-token'),
    );
  });

  it('fires onOpenSupport and opens the raw URL when onReject runs', async () => {
    const mockOnOpenSupport = jest.fn();

    navigateToSupportConsent(
      mockNavigation,
      mockOpen,
      METAMASK_SUPPORT_URL,
      mockOnOpenSupport,
    );
    const { onReject } = mockNavigate.mock.calls[0][1].params;
    // onReject now delegates to the async rejectSupportConsent, which fires
    // onOpenSupport only after the opener resolves — await so that
    // microtask has a chance to run before asserting.
    await onReject();

    expect(mockOnOpenSupport).toHaveBeenCalledTimes(1);
    expect(mockOpen).toHaveBeenCalledWith(METAMASK_SUPPORT_URL);
  });

  // Guards against a regression of the Bugbot-flagged timing bug: onOpenSupport
  // must not fire merely because onConfirm/onReject was invoked — only once the
  // opener itself has actually succeeded.
  it('does not fire onOpenSupport when the opener throws on confirm', async () => {
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');
    mockOpen.mockRejectedValueOnce(new Error('failed to open'));
    const mockOnOpenSupport = jest.fn();

    navigateToSupportConsent(
      mockNavigation,
      mockOpen,
      METAMASK_SUPPORT_URL,
      mockOnOpenSupport,
    );
    const { onConfirm } = mockNavigate.mock.calls[0][1].params;
    await onConfirm();

    expect(mockOnOpenSupport).not.toHaveBeenCalled();
  });

  it('skips the consent sheet and opens the enriched URL when the saved preference is to share', async () => {
    mockSecurityState(false, true);
    jest
      .mocked(Engine.context.AuthenticationController.getCustomerServiceToken)
      .mockResolvedValue('jwt-token');
    const mockOnOpenSupport = jest.fn();

    navigateToSupportConsent(
      mockNavigation,
      mockOpen,
      METAMASK_SUPPORT_URL,
      mockOnOpenSupport,
    );

    expect(mockNavigate).not.toHaveBeenCalled();
    await waitFor(() => expect(mockOnOpenSupport).toHaveBeenCalledTimes(1));
    expect(mockOpen).toHaveBeenCalledWith(
      expect.stringContaining('customer_service_token=jwt-token'),
    );
  });

  it('skips the consent sheet and opens the raw base URL when the saved preference is not to share', async () => {
    mockSecurityState(false, false);
    const mockOnOpenSupport = jest.fn();

    navigateToSupportConsent(
      mockNavigation,
      mockOpen,
      METAMASK_SUPPORT_URL,
      mockOnOpenSupport,
    );

    expect(mockNavigate).not.toHaveBeenCalled();
    await waitFor(() => expect(mockOnOpenSupport).toHaveBeenCalledTimes(1));
    expect(mockOpen).toHaveBeenCalledWith(METAMASK_SUPPORT_URL);
    expect(
      Engine.context.AuthenticationController.getCustomerServiceToken,
    ).not.toHaveBeenCalled();
  });

  it('shows the consent sheet when "Remember my support preference" is off, even with a saved choice', () => {
    mockSecurityState(true, true);

    navigateToSupportConsent(mockNavigation, mockOpen, METAMASK_SUPPORT_URL);

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockOpen).not.toHaveBeenCalled();
  });

  it('shows the consent sheet when remembering is on but no choice was saved yet', () => {
    mockSecurityState(false, null);

    navigateToSupportConsent(mockNavigation, mockOpen, METAMASK_SUPPORT_URL);

    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('shows the consent sheet when the store is not initialized', () => {
    mockGetState.mockImplementation(() => {
      throw new Error('Redux store does not exist!');
    });

    navigateToSupportConsent(mockNavigation, mockOpen, METAMASK_SUPPORT_URL);

    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });
});
