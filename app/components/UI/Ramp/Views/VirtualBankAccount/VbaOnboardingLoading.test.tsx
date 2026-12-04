import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import VbaOnboardingLoading, {
  VbaOnboardingLoadingSelectorsIDs,
} from './VbaOnboardingLoading';
import { VbaOnboardingStubSelectorsIDs } from './VbaOnboardingStub';
import {
  navigateToVbaOnboardingDestination,
  openAsOnlyOnboardingRoute,
  resolveVbaOnboarding,
  shouldShowVbaSplash,
} from './hooks/useVbaOnboardingRouting';
import { VbaOnboardingRoutes } from './routes';
import { VbaSplashSelectorsIDs } from './VbaSplash.testIds';
import { EMPTY_VBA_ONBOARDING_SNAPSHOT } from './vbaOnboardingSnapshot';
import { endVbaCufJourney, startVbaCufJourney } from './vbaCufTrace';
import { VBA_CUF_END_REASON } from './vbaCufTags';
import { useScreenPerformance } from '../../../../../hooks/useScreenPerformance';
import { VBA_SCREEN_ID } from './vbaScreenPerformance';

const mockGoBack = jest.fn();
const mockIsFocused = jest.fn(() => true);

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: (): {
    goBack: typeof mockGoBack;
    isFocused: typeof mockIsFocused;
  } => ({
    goBack: mockGoBack,
    isFocused: mockIsFocused,
  }),
}));

jest.mock('./hooks/useVbaOnboardingRouting', () => ({
  resolveVbaOnboarding: jest.fn(),
  navigateToVbaOnboardingDestination: jest.fn(),
  openAsOnlyOnboardingRoute: jest.fn(),
  shouldShowVbaSplash: jest.fn(() => false),
}));
jest.mock('../../../Money/hooks/useReduceMotion', () => ({
  useReduceMotion: () => false,
  useReduceMotionState: (): boolean => false,
}));

jest.mock('../../../../../hooks/useScreenPerformance', () => ({
  ...jest.requireActual('../../../../../hooks/useScreenPerformance'),
  useScreenPerformance: jest.fn(),
}));

jest.mock('./vbaCufTrace', () => ({
  endVbaCufJourney: jest.fn(),
  startVbaCufJourney: jest.fn(),
}));

const mockEndVbaCufJourney = jest.mocked(endVbaCufJourney);
const mockStartVbaCufJourney = jest.mocked(startVbaCufJourney);

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    log: jest.fn(),
    error: jest.fn(),
  },
}));

const mockResolve = jest.mocked(resolveVbaOnboarding);
const mockNavigateToDestination = jest.mocked(
  navigateToVbaOnboardingDestination,
);

const mockOpenAsOnlyOnboardingRoute = jest.mocked(openAsOnlyOnboardingRoute);

const mockShouldShowVbaSplash = jest.mocked(shouldShowVbaSplash);

const mockUseScreenPerformance = jest.mocked(useScreenPerformance);

const pending = () =>
  new Promise<Awaited<ReturnType<typeof resolveVbaOnboarding>>>(
    () => undefined,
  );

const renderLoading = (
  screen: React.ReactElement = <VbaOnboardingLoading />,
  { isUnlocked = true }: { isUnlocked?: boolean } = {},
) =>
  renderWithProvider(screen, {
    state: {
      engine: { backgroundState: { KeyringController: { isUnlocked } } },
    },
  });

describe('VbaOnboardingLoading', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsFocused.mockReturnValue(true);
    mockResolve.mockReturnValue(pending());
  });

  it('shows the fox loader and back button while status is loading', () => {
    const { getByTestId } = renderLoading();

    expect(
      getByTestId(VbaOnboardingLoadingSelectorsIDs.SPINNER),
    ).toBeOnTheScreen();

    fireEvent.press(getByTestId(VbaOnboardingLoadingSelectorsIDs.BACK_BUTTON));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockEndVbaCufJourney).toHaveBeenCalledWith(
      false,
      VBA_CUF_END_REASON.BAILED,
    );
  });

  it('hydrates with the caller-provided source', () => {
    renderLoading(
      <VbaOnboardingLoading
        route={{ params: { source: 'vba-home-card-get-started' } }}
      />,
    );

    expect(mockResolve).toHaveBeenCalledWith('vba-home-card-get-started');
  });

  it('waits for the store to show the unlocked keyring before hydrating', () => {
    const { getByTestId } = renderLoading(<VbaOnboardingLoading />, {
      isUnlocked: false,
    });

    expect(
      getByTestId(VbaOnboardingLoadingSelectorsIDs.SPINNER),
    ).toBeOnTheScreen();
    expect(mockResolve).not.toHaveBeenCalled();
  });

  it('opens vendor terms when hydrate returns an empty snapshot', async () => {
    const snapshot = { ...EMPTY_VBA_ONBOARDING_SNAPSHOT };
    mockResolve.mockResolvedValue({
      status: 'ready',
      destinationId: 'vendorTerms',
      snapshot,
    });

    renderLoading();

    await waitFor(() => {
      expect(mockNavigateToDestination).toHaveBeenCalledWith(
        expect.anything(),
        'vendorTerms',
        snapshot,
      );
    });
  });

  it('passes the snapshot when identity verification is the destination', async () => {
    const snapshot = {
      ...EMPTY_VBA_ONBOARDING_SNAPSHOT,
      sessionExists: true,
      vendorDisclaimersComplete: true,
      vendorTermsAcceptedLocally: true,
    };
    mockResolve.mockResolvedValue({
      status: 'ready',
      destinationId: 'identityVerification',
      snapshot,
    });

    renderLoading();

    await waitFor(() => {
      expect(mockNavigateToDestination).toHaveBeenCalledWith(
        expect.anything(),
        'identityVerification',
        snapshot,
      );
    });
  });

  it('shows the error stub and retries in place', async () => {
    let shouldFail = true;
    mockResolve.mockImplementation(async () => {
      if (shouldFail) {
        return { status: 'error' };
      }
      return {
        status: 'ready' as const,
        destinationId: 'email' as const,
        snapshot: {
          ...EMPTY_VBA_ONBOARDING_SNAPSHOT,
          vendorTermsAcceptedLocally: true,
        },
      };
    });

    const { getByTestId } = renderLoading();

    await waitFor(() => {
      expect(
        getByTestId(`${VbaOnboardingStubSelectorsIDs.CONTAINER}-error`),
      ).toBeOnTheScreen();
    });
    expect(mockNavigateToDestination).not.toHaveBeenCalled();

    shouldFail = false;
    fireEvent.press(getByTestId(VbaOnboardingStubSelectorsIDs.CONTINUE_BUTTON));

    expect(mockStartVbaCufJourney).toHaveBeenCalledWith('add_money_sheet');
    await waitFor(() => {
      expect(mockNavigateToDestination).toHaveBeenCalledWith(
        expect.anything(),
        'email',
        expect.objectContaining({ vendorTermsAcceptedLocally: true }),
      );
    });
  });

  it('shows the error stub when hydrate rejects', async () => {
    mockResolve.mockRejectedValue(new Error('hydrate failed'));

    const { getByTestId } = renderLoading();

    await waitFor(() => {
      expect(
        getByTestId(`${VbaOnboardingStubSelectorsIDs.CONTAINER}-error`),
      ).toBeOnTheScreen();
    });
    expect(mockNavigateToDestination).not.toHaveBeenCalled();
  });

  it('does not navigate when the screen unmounts before hydrate resolves', async () => {
    let finish: (
      value: Awaited<ReturnType<typeof resolveVbaOnboarding>>,
    ) => void = () => undefined;
    mockResolve.mockReturnValue(
      new Promise<Awaited<ReturnType<typeof resolveVbaOnboarding>>>(
        (resolve) => {
          finish = resolve;
        },
      ),
    );

    const { unmount } = renderLoading();
    unmount();

    finish({
      status: 'ready',
      destinationId: 'vendorTerms',
      snapshot: { ...EMPTY_VBA_ONBOARDING_SNAPSHOT },
    });

    await waitFor(() => {
      expect(mockResolve).toHaveBeenCalledTimes(1);
    });
    expect(mockNavigateToDestination).not.toHaveBeenCalled();
  });

  it('does not navigate when the screen loses focus before hydrate resolves', async () => {
    let finish: (
      value: Awaited<ReturnType<typeof resolveVbaOnboarding>>,
    ) => void = () => undefined;
    mockResolve.mockReturnValue(
      new Promise<Awaited<ReturnType<typeof resolveVbaOnboarding>>>(
        (resolve) => {
          finish = resolve;
        },
      ),
    );

    renderLoading();
    mockIsFocused.mockReturnValue(false);

    finish({
      status: 'ready',
      destinationId: 'vendorTerms',
      snapshot: { ...EMPTY_VBA_ONBOARDING_SNAPSHOT },
    });

    await waitFor(() => {
      expect(mockResolve).toHaveBeenCalledTimes(1);
    });
    expect(mockNavigateToDestination).not.toHaveBeenCalled();
  });

  describe('screen performance', () => {
    afterEach(() => {
      mockShouldShowVbaSplash.mockReturnValue(false);
    });

    it('records the loading screen id while the fox loader shows', () => {
      renderLoading();

      expect(mockUseScreenPerformance).toHaveBeenCalledWith(
        expect.objectContaining({
          screenId: VBA_SCREEN_ID.ONBOARDING_LOADING,
        }),
      );
      expect(mockUseScreenPerformance).not.toHaveBeenCalledWith(
        expect.objectContaining({ screenId: VBA_SCREEN_ID.SPLASH }),
      );
    });

    it('records the splash screen id while the splash shows', () => {
      mockShouldShowVbaSplash.mockReturnValue(true);

      renderLoading();

      expect(mockUseScreenPerformance).toHaveBeenCalledWith(
        expect.objectContaining({ screenId: VBA_SCREEN_ID.SPLASH }),
      );
      expect(mockUseScreenPerformance).not.toHaveBeenCalledWith(
        expect.objectContaining({
          screenId: VBA_SCREEN_ID.ONBOARDING_LOADING,
        }),
      );
    });
  });

  describe('first-time splash', () => {
    const readyVendorTerms = {
      status: 'ready' as const,
      destinationId: 'vendorTerms' as const,
      snapshot: { ...EMPTY_VBA_ONBOARDING_SNAPSHOT },
    };

    beforeEach(() => {
      mockShouldShowVbaSplash.mockReturnValue(true);
    });

    afterEach(() => {
      mockShouldShowVbaSplash.mockReturnValue(false);
    });

    it('shows the splash from the first render, with no fox loader, while status resolves', () => {
      const { getByTestId, queryByTestId } = renderLoading();

      expect(getByTestId(VbaSplashSelectorsIDs.CONTAINER)).toBeOnTheScreen();
      expect(
        queryByTestId(VbaOnboardingLoadingSelectorsIDs.SPINNER),
      ).not.toBeOnTheScreen();
      expect(mockNavigateToDestination).not.toHaveBeenCalled();
    });

    it('shows the fox loader, not the splash, to a user with local onboarding records', () => {
      mockShouldShowVbaSplash.mockReturnValue(false);

      const { getByTestId, queryByTestId } = renderLoading();

      expect(
        getByTestId(VbaOnboardingLoadingSelectorsIDs.SPINNER),
      ).toBeOnTheScreen();
      expect(
        queryByTestId(VbaSplashSelectorsIDs.CONTAINER),
      ).not.toBeOnTheScreen();
    });

    it.each(['email', 'kycPending'] as const)(
      'shows only the fox loader to a user who tapped Get account details and stopped at %s',
      async (destinationId) => {
        mockShouldShowVbaSplash.mockReturnValue(false);
        mockResolve.mockResolvedValue({
          status: 'ready',
          destinationId,
          snapshot: {
            ...EMPTY_VBA_ONBOARDING_SNAPSHOT,
            vendorTermsAcceptedLocally: true,
          },
        });

        const { getByTestId, queryByTestId } = renderLoading();

        expect(
          getByTestId(VbaOnboardingLoadingSelectorsIDs.SPINNER),
        ).toBeOnTheScreen();
        expect(
          queryByTestId(VbaSplashSelectorsIDs.CONTAINER),
        ).not.toBeOnTheScreen();
        await waitFor(() => {
          expect(mockNavigateToDestination).toHaveBeenCalledWith(
            expect.anything(),
            destinationId,
            expect.objectContaining({ vendorTermsAcceptedLocally: true }),
          );
        });
        expect(
          queryByTestId(VbaSplashSelectorsIDs.CONTAINER),
        ).not.toBeOnTheScreen();
      },
    );

    it('does not mark the splash seen when the user taps Get started', () => {
      const { getByTestId, store } = renderLoading();

      fireEvent.press(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON));

      expect(store.getState().user.vbaSplashSeen).toBe(false);
    });

    it('holds vendor terms until the user taps Get started', async () => {
      mockResolve.mockResolvedValue(readyVendorTerms);
      const { findByTestId, store } = renderLoading();

      const cta = await findByTestId(VbaSplashSelectorsIDs.CTA_BUTTON);
      expect(mockOpenAsOnlyOnboardingRoute).not.toHaveBeenCalled();
      expect(store.getState().user.vbaSplashSeen).toBe(false);

      fireEvent.press(cta);

      await waitFor(() => {
        expect(mockOpenAsOnlyOnboardingRoute).toHaveBeenCalledWith(
          expect.anything(),
          VbaOnboardingRoutes.VENDOR_TERMS,
        );
      });
      expect(store.getState().user.vbaSplashSeen).toBe(false);
    });

    it('opens vendor terms directly on Get started so the splash route does not open again', async () => {
      mockResolve.mockResolvedValue(readyVendorTerms);
      const { findByTestId } = renderLoading();

      fireEvent.press(await findByTestId(VbaSplashSelectorsIDs.CTA_BUTTON));

      await waitFor(() => {
        expect(mockOpenAsOnlyOnboardingRoute).toHaveBeenCalledTimes(1);
      });
      expect(mockOpenAsOnlyOnboardingRoute).not.toHaveBeenCalledWith(
        expect.anything(),
        VbaOnboardingRoutes.SPLASH,
      );
      expect(mockNavigateToDestination).not.toHaveBeenCalled();
    });

    it('navigates once status resolves when Get started was tapped early', async () => {
      let resolvePending: (
        value: Awaited<ReturnType<typeof resolveVbaOnboarding>>,
      ) => void = () => undefined;
      mockResolve.mockReturnValue(
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
      );
      const { getByTestId } = renderLoading();

      fireEvent.press(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON));
      expect(mockOpenAsOnlyOnboardingRoute).not.toHaveBeenCalled();
      expect(getByTestId(VbaSplashSelectorsIDs.CTA_SPINNER)).toBeOnTheScreen();

      resolvePending(readyVendorTerms);

      await waitFor(() => {
        expect(mockOpenAsOnlyOnboardingRoute).toHaveBeenCalledTimes(1);
      });
      expect(mockOpenAsOnlyOnboardingRoute).toHaveBeenCalledWith(
        expect.anything(),
        VbaOnboardingRoutes.VENDOR_TERMS,
      );
    });

    it('routes an existing customer with no local record from the splash once status resolves', async () => {
      let finish: (
        value: Awaited<ReturnType<typeof resolveVbaOnboarding>>,
      ) => void = () => undefined;
      mockResolve.mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      const { getByTestId, queryByTestId } = renderLoading();
      expect(getByTestId(VbaSplashSelectorsIDs.CONTAINER)).toBeOnTheScreen();

      finish({
        status: 'ready',
        destinationId: 'complete',
        snapshot: {
          ...EMPTY_VBA_ONBOARDING_SNAPSHOT,
          sessionExists: true,
          vendorDisclaimersComplete: true,
          sessionDisclaimersComplete: true,
          kycStatus: 'approved',
          autorampStatus: 'ready',
        },
      });

      await waitFor(() => {
        expect(mockNavigateToDestination).toHaveBeenCalledWith(
          expect.anything(),
          'complete',
          expect.anything(),
        );
      });
      expect(
        queryByTestId(VbaOnboardingLoadingSelectorsIDs.SPINNER),
      ).not.toBeOnTheScreen();
    });

    it('keeps the splash when hydrate stores a KYC session and still lands on vendor terms', async () => {
      mockResolve.mockImplementation(async () => {
        mockShouldShowVbaSplash.mockReturnValue(false);
        return readyVendorTerms;
      });
      const { getByTestId } = renderLoading();

      fireEvent.press(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON));

      await waitFor(() => {
        expect(mockOpenAsOnlyOnboardingRoute).toHaveBeenCalledWith(
          expect.anything(),
          VbaOnboardingRoutes.VENDOR_TERMS,
        );
      });
      expect(mockNavigateToDestination).not.toHaveBeenCalled();
    });

    it('does not hold a destination other than vendor terms', async () => {
      mockResolve.mockResolvedValue({
        status: 'ready',
        destinationId: 'kycPending',
        snapshot: { ...EMPTY_VBA_ONBOARDING_SNAPSHOT },
      });

      renderLoading();

      await waitFor(() => {
        expect(mockNavigateToDestination).toHaveBeenCalledWith(
          expect.anything(),
          'kycPending',
          expect.anything(),
        );
      });
    });

    it('goes back on Not now without marking the splash seen', () => {
      const { getByTestId, store } = renderLoading();

      fireEvent.press(getByTestId(VbaSplashSelectorsIDs.DISMISS_BUTTON));

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(store.getState().user.vbaSplashSeen).toBe(false);
    });

    it('shows the splash again on the next visit after Not now', () => {
      const firstVisit = renderLoading();
      fireEvent.press(
        firstVisit.getByTestId(VbaSplashSelectorsIDs.DISMISS_BUTTON),
      );
      firstVisit.unmount();
      mockShouldShowVbaSplash.mockImplementation(
        () => !firstVisit.store.getState().user.vbaSplashSeen,
      );

      const { getByTestId } = renderLoading();

      expect(getByTestId(VbaSplashSelectorsIDs.CONTAINER)).toBeOnTheScreen();
    });

    it('does not open vendor terms when Not now is pressed after Get started while status is loading', async () => {
      let resolvePending: (
        value: Awaited<ReturnType<typeof resolveVbaOnboarding>>,
      ) => void = () => undefined;
      mockResolve.mockReturnValue(
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
      );
      const { getByTestId, queryByTestId } = renderLoading();

      fireEvent.press(getByTestId(VbaSplashSelectorsIDs.CTA_BUTTON));
      expect(getByTestId(VbaSplashSelectorsIDs.CTA_SPINNER)).toBeOnTheScreen();

      fireEvent.press(getByTestId(VbaSplashSelectorsIDs.DISMISS_BUTTON));
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(
        queryByTestId(VbaSplashSelectorsIDs.CTA_SPINNER),
      ).not.toBeOnTheScreen();

      resolvePending(readyVendorTerms);

      await waitFor(() => {
        expect(mockResolve).toHaveBeenCalledTimes(1);
      });
      expect(mockOpenAsOnlyOnboardingRoute).not.toHaveBeenCalled();
      expect(mockNavigateToDestination).not.toHaveBeenCalled();
    });

    it('does not navigate when Not now is pressed before a direct destination resolves', async () => {
      let resolvePending: (
        value: Awaited<ReturnType<typeof resolveVbaOnboarding>>,
      ) => void = () => undefined;
      mockResolve.mockReturnValue(
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
      );
      const { getByTestId } = renderLoading();

      fireEvent.press(getByTestId(VbaSplashSelectorsIDs.DISMISS_BUTTON));

      resolvePending({
        status: 'ready',
        destinationId: 'complete',
        snapshot: { ...EMPTY_VBA_ONBOARDING_SNAPSHOT },
      });

      await waitFor(() => {
        expect(mockResolve).toHaveBeenCalledTimes(1);
      });
      expect(mockNavigateToDestination).not.toHaveBeenCalled();
      expect(mockOpenAsOnlyOnboardingRoute).not.toHaveBeenCalled();
    });
  });
});
