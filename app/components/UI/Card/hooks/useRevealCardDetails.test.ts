import { renderHook, act } from '@testing-library/react-hooks';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { toast } from '@metamask/design-system-react-native';
import {
  selectCardActiveProviderId,
  selectIsCardAuthenticated,
} from '../../../../selectors/cardController';
import { ReauthenticateErrorType } from '../../../../core/Authentication/types';
import { CardType } from '../types';
import { useRevealCardDetails } from './useRevealCardDetails';

const mockNavigate = jest.fn();
const mockReauthenticate = jest.fn();
const mockFetchCardDetailsToken = jest.fn();
const mockClearImageUrl = jest.fn();
const mockOnImageLoad = jest.fn();
const mockGetCardSensitiveDetails = jest.fn();
const mockSetString = jest.fn();
const mockTrackEvent = jest.fn();
const mockWithBiometricAuth = jest.fn(
  async ({
    onSuccess,
    reauthenticate,
  }: {
    onSuccess: () => void | Promise<void>;
    reauthenticate: () => Promise<unknown>;
  }) => {
    await reauthenticate();
    await onSuccess();
  },
);

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(),
}));

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ...actual,
    toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  };
});

jest.mock('../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: (...args: unknown[]) => mockTrackEvent(...args),
    createEventBuilder: () => ({
      addProperties: () => ({
        build: () => ({}),
      }),
    }),
  }),
}));

jest.mock('../../../../core/Authentication/hooks/useAuthentication', () => ({
  __esModule: true,
  default: () => ({ reauthenticate: mockReauthenticate }),
}));

let mockNetworkTier: string | null = null;

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockNetworkTier,
}));

jest.mock('./useCardDetailsToken', () => {
  const React = jest.requireActual('react');
  const useCardDetailsToken = () => {
    const [imageUrl, setImageUrl] = React.useState(null as string | null);
    const [hostedPageUrl, setHostedPageUrl] = React.useState(
      null as string | null,
    );
    const clearImageUrl = React.useCallback(() => {
      setImageUrl(null);
      setHostedPageUrl(null);
      mockClearImageUrl();
    }, []);
    const fetchCardDetailsToken = React.useCallback(
      async (cardType: unknown) => {
        const response = (await mockFetchCardDetailsToken(cardType)) as {
          hostedPageUrl?: string;
          imageUrl?: string;
        } | null;
        if (response?.hostedPageUrl) {
          setImageUrl(null);
          setHostedPageUrl(response.hostedPageUrl);
        } else if (response?.imageUrl) {
          setHostedPageUrl(null);
          setImageUrl(response.imageUrl);
        }
        return response;
      },
      [],
    );
    return {
      fetchCardDetailsToken,
      isLoading: false,
      isImageLoading: false,
      onImageLoad: mockOnImageLoad,
      imageUrl,
      hostedPageUrl,
      clearImageUrl,
    };
  };
  return {
    __esModule: true,
    default: useCardDetailsToken,
  };
});

jest.mock('../util/withBiometricAuth', () => ({
  withBiometricAuth: (
    ...args: [
      {
        onSuccess: () => void | Promise<void>;
        reauthenticate: () => Promise<unknown>;
      },
    ]
  ) => mockWithBiometricAuth(...args),
}));

jest.mock('../../../../core/ClipboardManager', () => ({
  __esModule: true,
  default: {
    setString: (value: string) => mockSetString(value),
  },
}));

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      CardController: {
        getCardSensitiveDetails: () => mockGetCardSensitiveDetails(),
      },
    },
  },
}));

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => key,
}));

const mockUseNavigation = useNavigation as jest.MockedFunction<
  typeof useNavigation
>;
const mockUseSelector = useSelector as jest.MockedFunction<typeof useSelector>;

const SENSITIVE_DETAILS = {
  pan: '4111111111111111',
  cvv2: '123',
  expiry: '202512',
  embossedName: 'TEST USER',
};

function setup({
  isAuthenticated = true,
  supportsSensitiveDetailsView = false,
}: {
  isAuthenticated?: boolean;
  supportsSensitiveDetailsView?: boolean;
} = {}) {
  mockUseNavigation.mockReturnValue({ navigate: mockNavigate } as never);
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectIsCardAuthenticated) {
      return isAuthenticated;
    }
    if (selector === selectCardActiveProviderId) {
      return supportsSensitiveDetailsView ? 'immersve' : 'baanx';
    }
    return undefined;
  });

  return renderHook(() =>
    useRevealCardDetails({
      cardType: CardType.VIRTUAL,
      capabilities: {
        supportsSensitiveDetailsView,
      } as never,
    }),
  );
}

describe('useRevealCardDetails', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNetworkTier = null;
    mockReauthenticate.mockResolvedValue(undefined);
    mockFetchCardDetailsToken.mockResolvedValue({
      url: 'https://example.com/card.png',
    });
    mockGetCardSensitiveDetails.mockResolvedValue(SENSITIVE_DETAILS);
    mockWithBiometricAuth.mockImplementation(
      async ({
        onSuccess,
        reauthenticate,
      }: {
        onSuccess: () => void | Promise<void>;
        reauthenticate: () => Promise<unknown>;
      }) => {
        await reauthenticate();
        await onSuccess();
      },
    );
  });

  it('does nothing when the user is not authenticated', async () => {
    const { result } = setup({ isAuthenticated: false });

    await act(async () => {
      await result.current.revealCardDetails();
    });

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockWithBiometricAuth).not.toHaveBeenCalled();
  });

  it('fetches a Baanx secure image after biometric success', async () => {
    mockFetchCardDetailsToken.mockResolvedValue({
      token: 'tok',
      imageUrl: 'https://example.com/card.png',
    });

    const { result } = setup({ supportsSensitiveDetailsView: false });

    await act(async () => {
      await result.current.revealCardDetails();
    });

    expect(mockWithBiometricAuth).toHaveBeenCalled();
    expect(mockFetchCardDetailsToken).toHaveBeenCalledWith(CardType.VIRTUAL);
    expect(mockGetCardSensitiveDetails).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows the hosted page in place when the token response includes hostedPageUrl', async () => {
    const hostedPageUrl = 'https://cards.example/card/details?token=hosted';
    mockFetchCardDetailsToken.mockResolvedValue({
      token: 'hosted',
      hostedPageUrl,
      imageUrl: 'https://cards.example/details-image?token=hosted',
    });

    const { result } = setup({ supportsSensitiveDetailsView: false });

    await act(async () => {
      await result.current.viewCardDetailsAction();
    });

    expect(result.current.cardDetailsHostedPageUrl).toBe(hostedPageUrl);
    expect(result.current.isDetailsVisible).toBe(true);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('hides hosted card details on a second view action', async () => {
    const hostedPageUrl = 'https://cards.example/card/details?token=hosted';
    mockFetchCardDetailsToken.mockResolvedValue({
      token: 'hosted',
      hostedPageUrl,
    });

    const { result } = setup({ supportsSensitiveDetailsView: false });

    await act(async () => {
      await result.current.viewCardDetailsAction();
    });
    expect(result.current.isDetailsVisible).toBe(true);

    await act(async () => {
      await result.current.viewCardDetailsAction();
    });

    expect(result.current.cardDetailsHostedPageUrl).toBeNull();
    expect(result.current.isDetailsVisible).toBe(false);
    expect(mockClearImageUrl).toHaveBeenCalled();
    expect(mockFetchCardDetailsToken).toHaveBeenCalledTimes(1);
  });

  it('shows an error toast and skips biometrics when the network is offline', async () => {
    mockNetworkTier = 'NONE';

    const { result } = setup({ supportsSensitiveDetailsView: false });

    await act(async () => {
      await result.current.viewCardDetailsAction();
    });

    expect(mockWithBiometricAuth).not.toHaveBeenCalled();
    expect(mockReauthenticate).not.toHaveBeenCalled();
    expect(mockTrackEvent).not.toHaveBeenCalled();
    expect(mockFetchCardDetailsToken).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'card.card_home.view_card_details_error',
        severity: 'warning',
        hasNoTimeout: false,
        showCloseButton: false,
      }),
    );
  });

  it('skips biometrics when the digital-wallet auto-reveal runs offline', async () => {
    mockNetworkTier = 'NONE';

    const { result } = setup({ supportsSensitiveDetailsView: false });

    await act(async () => {
      await result.current.revealCardDetails();
    });

    expect(mockWithBiometricAuth).not.toHaveBeenCalled();
    expect(mockReauthenticate).not.toHaveBeenCalled();
    expect(mockTrackEvent).not.toHaveBeenCalled();
    expect(mockFetchCardDetailsToken).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'card.card_home.view_card_details_error',
      }),
    );
  });

  it('fetches Immersve sensitive fields after biometric success', async () => {
    const { result } = setup({ supportsSensitiveDetailsView: true });

    await act(async () => {
      await result.current.revealCardDetails();
    });

    expect(mockGetCardSensitiveDetails).toHaveBeenCalled();
    expect(result.current.cardSensitiveDetails).toEqual(SENSITIVE_DETAILS);
    expect(mockFetchCardDetailsToken).not.toHaveBeenCalled();
  });

  it('falls through withBiometricAuth for password-sheet fallback', async () => {
    mockWithBiometricAuth.mockImplementationOnce(
      async ({
        onSuccess,
        reauthenticate,
      }: {
        onSuccess: () => void | Promise<void>;
        reauthenticate: () => Promise<unknown>;
      }) => {
        try {
          await reauthenticate();
        } catch {
          return;
        }
        await onSuccess();
      },
    );
    mockReauthenticate.mockRejectedValueOnce(
      new Error(ReauthenticateErrorType.PASSWORD_NOT_SET_WITH_BIOMETRICS),
    );

    const { result } = setup({ supportsSensitiveDetailsView: true });

    await act(async () => {
      await result.current.revealCardDetails();
    });

    expect(mockWithBiometricAuth).toHaveBeenCalled();
    expect(mockGetCardSensitiveDetails).not.toHaveBeenCalled();
  });

  it('does not fetch details when biometric auth is cancelled', async () => {
    mockWithBiometricAuth.mockImplementationOnce(async () => undefined);

    const { result } = setup({ supportsSensitiveDetailsView: true });

    await act(async () => {
      await result.current.revealCardDetails();
    });

    expect(mockGetCardSensitiveDetails).not.toHaveBeenCalled();
    expect(result.current.isDetailsVisible).toBe(false);
  });

  it('toggles hide via viewCardDetailsAction when details are visible', async () => {
    const { result } = setup({ supportsSensitiveDetailsView: true });

    await act(async () => {
      await result.current.viewCardDetailsAction();
    });
    expect(result.current.cardSensitiveDetails).toEqual(SENSITIVE_DETAILS);

    await act(async () => {
      await result.current.viewCardDetailsAction();
    });

    expect(result.current.cardSensitiveDetails).toBeNull();
    expect(mockClearImageUrl).toHaveBeenCalled();
  });

  it('copies PAN and shows a toast', () => {
    const { result } = setup();

    act(() => {
      result.current.copyCardDetail('4111111111111111');
    });

    expect(mockSetString).toHaveBeenCalledWith('4111111111111111');
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'card.card_home.card_details.copied',
        severity: 'default',
        hasNoTimeout: false,
        showCloseButton: false,
      }),
    );
  });

  it('clears sensitive details on unmount', async () => {
    const { result, unmount } = setup({ supportsSensitiveDetailsView: true });

    await act(async () => {
      await result.current.revealCardDetails();
    });
    expect(result.current.cardSensitiveDetails).toEqual(SENSITIVE_DETAILS);

    unmount();

    expect(mockClearImageUrl).toHaveBeenCalled();
  });

  it('shows an error toast when image fetch fails', async () => {
    mockFetchCardDetailsToken.mockRejectedValueOnce(new Error('network'));

    const { result } = setup({ supportsSensitiveDetailsView: false });

    await act(async () => {
      await result.current.revealCardDetails();
    });

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'card.card_home.view_card_details_error',
        severity: 'warning',
        hasNoTimeout: false,
        showCloseButton: false,
      }),
    );
  });

  it('clears the image URL and toasts on image error', () => {
    const { result } = setup();

    act(() => {
      result.current.onCardDetailsImageError();
    });

    expect(mockClearImageUrl).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'card.card_home.view_card_details_error',
        severity: 'warning',
        hasNoTimeout: false,
        showCloseButton: false,
      }),
    );
  });
});
