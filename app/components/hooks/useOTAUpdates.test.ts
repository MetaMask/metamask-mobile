import { act, renderHook } from '@testing-library/react-hooks';
import { waitFor } from '@testing-library/react-native';
import {
  checkForUpdateAsync,
  fetchUpdateAsync,
  reloadAsync,
  UpdateCheckResultNotAvailableReason,
} from 'expo-updates';
import { useOTAUpdates } from './useOTAUpdates';
import Logger from '../../util/Logger';

jest.mock('expo-updates', () => ({
  checkForUpdateAsync: jest.fn(),
  fetchUpdateAsync: jest.fn(),
  reloadAsync: jest.fn().mockResolvedValue(undefined),
}));

const mockNavigate = jest.fn();
const mockGetState = jest.fn();
let mockStateListener: (() => void) | undefined;

const mockNavigation = {
  navigate: mockNavigate,
  getState: mockGetState,
  addListener: (_event: string, listener: () => void) => {
    mockStateListener = listener;
    return jest.fn();
  },
};

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
}));

let mockIsShellTransitionComplete = true;
jest.mock('./useScreenTransitionComplete', () => ({
  __esModule: true,
  default: () => mockIsShellTransitionComplete,
}));

// `App` renders inside NavigationProvider's `NavigationChildren` screen, so the
// app routes live in that route's nested state.
const withProvider = (routeName: string) => ({
  index: 0,
  routes: [
    {
      name: 'NavigationChildren',
      state: { index: 0, routes: [{ name: routeName }] },
    },
  ],
});
const homeState = withProvider('HomeNav');
const loginState = withProvider('Login');

const mockSelectOtaUpdatesEnabledFlag = jest.fn();
jest.mock('../../selectors/featureFlagController/otaUpdates', () => ({
  selectOtaUpdatesEnabledFlag: () => mockSelectOtaUpdatesEnabledFlag(),
}));

const mockSelectCompletedOnboarding = jest.fn();
jest.mock('../../selectors/onboarding', () => ({
  selectCompletedOnboarding: () => mockSelectCompletedOnboarding(),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: () => unknown) => selector(),
}));

jest.mock('../../util/Logger', () => ({
  log: jest.fn(),
  error: jest.fn(),
}));

const mockManifest = {
  id: '1',
  createdAt: '2021-01-01',
  runtimeVersion: '1.0.0',
  launchAsset: {
    url: 'https://example.com/asset.js',
  },
  assets: [],
  metadata: {},
  extra: undefined,
};

describe('useOTAUpdates', () => {
  const mockCheckForUpdateAsync = checkForUpdateAsync as jest.MockedFunction<
    typeof checkForUpdateAsync
  >;
  const mockFetchUpdateAsync = fetchUpdateAsync as jest.MockedFunction<
    typeof fetchUpdateAsync
  >;
  const mockLoggerError = Logger.error as jest.MockedFunction<
    typeof Logger.error
  >;
  const mockLoggerLog = Logger.log as jest.MockedFunction<typeof Logger.log>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectOtaUpdatesEnabledFlag.mockReturnValue(true);
    mockSelectCompletedOnboarding.mockReturnValue(true);
    mockGetState.mockReturnValue(homeState);
    mockStateListener = undefined;
    mockIsShellTransitionComplete = true;
    (global as unknown as { __DEV__: boolean }).__DEV__ = false;
  });

  it('does not check for updates when feature flag is disabled', async () => {
    mockSelectOtaUpdatesEnabledFlag.mockReturnValue(false);

    renderHook(() => useOTAUpdates());

    await waitFor(() => {
      expect(mockCheckForUpdateAsync).not.toHaveBeenCalled();
    });
  });

  it('skips update check in development mode even when feature flag is enabled', async () => {
    (global as unknown as { __DEV__: boolean }).__DEV__ = true;

    renderHook(() => useOTAUpdates());

    await waitFor(() => {
      expect(mockCheckForUpdateAsync).not.toHaveBeenCalled();
    });
  });

  it('logs no available update when feature flag is enabled', async () => {
    mockCheckForUpdateAsync.mockResolvedValue({
      isAvailable: false,
      isRollBackToEmbedded: false,
      reason:
        'noUpdateAvailableOnServer' as UpdateCheckResultNotAvailableReason,
      manifest: undefined,
    });

    renderHook(() => useOTAUpdates());

    await waitFor(() => {
      expect(mockCheckForUpdateAsync).toHaveBeenCalledTimes(1);
      expect(mockLoggerLog).toHaveBeenCalledWith(
        'OTA Updates: No updates available',
      );
      expect(mockFetchUpdateAsync).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  it('logs when update is fetched but not new', async () => {
    mockCheckForUpdateAsync.mockResolvedValue({
      isAvailable: true,
      manifest: mockManifest,
      isRollBackToEmbedded: false,
      reason: undefined,
    });
    mockFetchUpdateAsync.mockResolvedValue({
      isNew: false,
      isRollBackToEmbedded: false,
      manifest: undefined,
    });

    renderHook(() => useOTAUpdates());

    await waitFor(() => {
      expect(mockCheckForUpdateAsync).toHaveBeenCalledTimes(1);
      expect(mockFetchUpdateAsync).toHaveBeenCalledTimes(1);
      expect(mockLoggerLog).toHaveBeenCalledWith(
        'OTA Updates: Update fetched but not new',
      );
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  it('navigates to OTA update modal when a new update is available and user has completed onboarding', async () => {
    mockSelectCompletedOnboarding.mockReturnValue(true);
    mockCheckForUpdateAsync.mockResolvedValue({
      isAvailable: true,
      manifest: mockManifest,
      isRollBackToEmbedded: false,
      reason: undefined,
    });
    mockFetchUpdateAsync.mockResolvedValue({
      isNew: true,
      isRollBackToEmbedded: false,
      manifest: mockManifest,
    });

    const mockReloadAsync = reloadAsync as jest.MockedFunction<
      typeof reloadAsync
    >;

    renderHook(() => useOTAUpdates());

    await waitFor(() => {
      expect(mockCheckForUpdateAsync).toHaveBeenCalledTimes(1);
      expect(mockFetchUpdateAsync).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith(
        'RootModalFlow',
        expect.objectContaining({
          screen: 'OTAUpdatesModal',
        }),
      );
      expect(mockReloadAsync).not.toHaveBeenCalled();
    });
  });

  it('does not reload or show modal when a new update is available and user has not completed onboarding (applies on next launch)', async () => {
    mockSelectCompletedOnboarding.mockReturnValue(false);
    mockCheckForUpdateAsync.mockResolvedValue({
      isAvailable: true,
      manifest: mockManifest,
      isRollBackToEmbedded: false,
      reason: undefined,
    });
    mockFetchUpdateAsync.mockResolvedValue({
      isNew: true,
      isRollBackToEmbedded: false,
      manifest: mockManifest,
    });

    const mockReloadAsync = reloadAsync as jest.MockedFunction<
      typeof reloadAsync
    >;

    renderHook(() => useOTAUpdates());

    await waitFor(() => {
      expect(mockCheckForUpdateAsync).toHaveBeenCalledTimes(1);
      expect(mockFetchUpdateAsync).toHaveBeenCalledTimes(1);
      expect(mockReloadAsync).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(mockLoggerLog).toHaveBeenCalledWith(
        'OTA Updates: New update available on onboarding, will apply on next launch',
      );
    });
  });

  it('waits for unlock to reset to Home before showing the OTA update modal', async () => {
    mockGetState.mockReturnValue(loginState);
    mockCheckForUpdateAsync.mockResolvedValue({
      isAvailable: true,
      manifest: mockManifest,
      isRollBackToEmbedded: false,
      reason: undefined,
    });
    mockFetchUpdateAsync.mockResolvedValue({
      isNew: true,
      isRollBackToEmbedded: false,
      manifest: mockManifest,
    });

    renderHook(() => useOTAUpdates());

    await waitFor(() => expect(mockStateListener).toBeDefined());
    expect(mockNavigate).not.toHaveBeenCalled();

    mockGetState.mockReturnValue(homeState);
    act(() => mockStateListener?.());

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(
      'RootModalFlow',
      expect.objectContaining({ screen: 'OTAUpdatesModal' }),
    );
  });

  it('waits for the shell transition before showing the OTA update modal', async () => {
    mockIsShellTransitionComplete = false;
    mockCheckForUpdateAsync.mockResolvedValue({
      isAvailable: true,
      manifest: mockManifest,
      isRollBackToEmbedded: false,
      reason: undefined,
    });
    mockFetchUpdateAsync.mockResolvedValue({
      isNew: true,
      isRollBackToEmbedded: false,
      manifest: mockManifest,
    });

    const { rerender } = renderHook(() => useOTAUpdates());

    await waitFor(() => {
      expect(mockFetchUpdateAsync).toHaveBeenCalledTimes(1);
    });
    expect(mockNavigate).not.toHaveBeenCalled();

    mockIsShellTransitionComplete = true;
    rerender();

    expect(mockNavigate).toHaveBeenCalledWith(
      'RootModalFlow',
      expect.objectContaining({ screen: 'OTAUpdatesModal' }),
    );
  });

  it('does not navigate when the update check finishes after unmount', async () => {
    let resolveFetch: (
      result: Awaited<ReturnType<typeof fetchUpdateAsync>>,
    ) => void = () => undefined;
    mockCheckForUpdateAsync.mockResolvedValue({
      isAvailable: true,
      manifest: mockManifest,
      isRollBackToEmbedded: false,
      reason: undefined,
    });
    jest.mocked(fetchUpdateAsync).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = (result) => {
            resolve(result);
          };
        }),
    );

    const { unmount } = renderHook(() => useOTAUpdates());

    await waitFor(() => {
      expect(mockFetchUpdateAsync).toHaveBeenCalledTimes(1);
    });
    unmount();
    await act(async () => {
      resolveFetch({
        isNew: true,
        isRollBackToEmbedded: false,
        manifest: mockManifest,
      });
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('logs error on update check failure', async () => {
    const mockError = new Error('Update check failed');
    mockCheckForUpdateAsync.mockRejectedValue(mockError);

    renderHook(() => useOTAUpdates());

    await waitFor(() => {
      expect(mockLoggerError).toHaveBeenCalledWith(
        mockError,
        'OTA Updates: Error checking for updates, continuing with current version',
      );
      expect(mockFetchUpdateAsync).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });
});
