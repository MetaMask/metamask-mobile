import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { createPerpPosition } from '#app/core/Social/testUtils';
import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import Routes from '../../../../constants/navigation/Routes';
import { selectInternalAccounts } from '../../../../selectors/accountsController';
import { selectSelectedAccountGroupInternalAccounts } from '../../../../selectors/multichainAccounts/accountTreeController';
import { useOpenSocialPostComposer } from './useOpenSocialPostComposer';
import type { UseMyProfileResult } from '../MyProfileView/hooks';

const mockNavigate = jest.fn();
const mockToast = jest.mocked(toast);
const mockUseMyProfile = jest.fn<UseMyProfileResult, []>();

jest.mock('@metamask/design-system-react-native', () => {
  const actual = jest.requireActual('@metamask/design-system-react-native');
  return {
    ...actual,
    toast: Object.assign(jest.fn(), { dismiss: jest.fn() }),
  };
});

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('../MyProfileView/hooks', () => ({
  useMyProfile: () => mockUseMyProfile(),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string, vars?: Record<string, string>) =>
    vars ? `${key}:${JSON.stringify(vars)}` : key,
}));

const LINKED_ID = 'acc-linked';
const LINKED_ADDRESS = '0x1111111111111111111111111111111111111111';
const OTHER_ID = 'acc-other';
const OTHER_ADDRESS = '0x2222222222222222222222222222222222222222';

const linkedAccount = {
  id: LINKED_ID,
  address: LINKED_ADDRESS,
  metadata: { name: 'Social Wallet' },
};

const otherAccount = {
  id: OTHER_ID,
  address: OTHER_ADDRESS,
  metadata: { name: 'Other' },
};

const mockSelectors = (
  internalAccounts: unknown[],
  selectedGroupAccounts: unknown[],
) => {
  (useSelector as jest.Mock).mockImplementation((selector: unknown) => {
    if (selector === selectInternalAccounts) {
      return internalAccounts;
    }
    if (selector === selectSelectedAccountGroupInternalAccounts) {
      return selectedGroupAccounts;
    }
    return undefined;
  });
};

describe('useOpenSocialPostComposer', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseMyProfile.mockReturnValue({
      profile: {
        profileId: 'current-user',
        displayName: 'Giga Whale',
        handle: 'giga-whale',
        linkedAccountId: LINKED_ID,
        linkedAccountAddress: LINKED_ADDRESS,
      },
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });
    mockSelectors([linkedAccount, otherAccount], [linkedAccount]);
  });

  it('navigates to the post composer when the linked wallet is present', () => {
    const { result } = renderHook(() => useOpenSocialPostComposer());

    result.current.openComposer();

    expect(mockNavigate).toHaveBeenCalledWith(Routes.SOCIAL.POST_COMPOSER);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('forwards share options to the composer as route params', () => {
    const options = {
      position: createPerpPosition({ profileId: 'current-user' }),
      entryPoint: 'perps' as const,
    };
    const { result } = renderHook(() => useOpenSocialPostComposer());

    result.current.openComposer(options);

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.POST_COMPOSER,
      options,
    );
  });

  it('forwards the analytics source of a blank composer as a route param', () => {
    const options = {
      composerEntry: 'my_profile' as const,
      analyticsSource: 'my_profile' as const,
    };
    const { result } = renderHook(() => useOpenSocialPostComposer());

    result.current.openComposer(options);

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.POST_COMPOSER,
      options,
    );
  });

  it('navigates to profile onboarding when no linked wallet is set', () => {
    mockUseMyProfile.mockReturnValue({
      profile: null,
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    });

    const { result } = renderHook(() => useOpenSocialPostComposer());

    result.current.openComposer();

    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.SOCIAL.PROFILE_ONBOARDING,
      {
        trigger: 'post_composer',
      },
    );
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('shows an error toast and does not open the composer when the linked wallet is missing', () => {
    mockSelectors([otherAccount], [otherAccount]);

    const { result } = renderHook(() => useOpenSocialPostComposer());

    result.current.openComposer();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: ToastSeverity.Danger,
        title: 'social_leaderboard.composer.linked_account_missing',
      }),
    );
  });

  it('shows an info toast then opens the composer when a different group is selected', () => {
    mockSelectors([linkedAccount, otherAccount], [otherAccount]);

    const { result } = renderHook(() => useOpenSocialPostComposer());

    result.current.openComposer();

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title:
          'social_leaderboard.composer.showing_linked_account:{"account":"Social Wallet"}',
        startAccessory: expect.anything(),
      }),
    );
    expect(mockNavigate).toHaveBeenCalledWith(Routes.SOCIAL.POST_COMPOSER);
  });
});
