import { renderHook, act } from '@testing-library/react-hooks';
import { useMoneySplashRedirect } from './useMoneySplashRedirect';
import { useMoneyAccountDeposit } from './useMoneyAccount';
import { useMoneyHomeNavigation } from './useMoneyHomeNavigation';
import Routes from '../../../../constants/navigation/Routes';
import { MoneyPostOnboardingRedirectType } from '../types/navigation';
import type { ConfirmationLaunchSource } from '../../../Views/confirmations/components/confirm/confirm-component';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockCanGoBack = jest.fn();
const mockInitiateDeposit = jest.fn();
const mockNavigateToMoneyHome = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    canGoBack: mockCanGoBack,
  }),
}));

jest.mock('./useMoneyAccount', () => ({
  useMoneyAccountDeposit: jest.fn(),
}));

jest.mock('./useMoneyHomeNavigation', () => ({
  useMoneyHomeNavigation: jest.fn(),
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

const mockUseMoneyAccountDeposit = jest.mocked(useMoneyAccountDeposit);
const mockUseMoneyHomeNavigation = jest.mocked(useMoneyHomeNavigation);

describe('useMoneySplashRedirect', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseMoneyAccountDeposit.mockReturnValue({
      initiateDeposit: mockInitiateDeposit,
    });
    mockUseMoneyHomeNavigation.mockReturnValue({
      navigateToMoneyHome: mockNavigateToMoneyHome,
    });
    mockInitiateDeposit.mockResolvedValue(undefined);
    mockCanGoBack.mockReturnValue(true);
  });

  it('returns to the previous screen after a BACK redirect', () => {
    const { result } = renderHook(() =>
      useMoneySplashRedirect({
        type: MoneyPostOnboardingRedirectType.BACK,
      }),
    );

    act(() => result.current.redirectAfterSplash());

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockInitiateDeposit).not.toHaveBeenCalled();
    expect(mockNavigateToMoneyHome).not.toHaveBeenCalled();
  });

  it('goes to Money home after a BACK redirect when there is no previous screen', () => {
    mockCanGoBack.mockReturnValue(false);
    const { result } = renderHook(() =>
      useMoneySplashRedirect({
        type: MoneyPostOnboardingRedirectType.BACK,
      }),
    );

    act(() => result.current.redirectAfterSplash());

    expect(mockNavigateToMoneyHome).toHaveBeenCalledWith({
      skipFtueRedirect: true,
    });
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it.each([
    ['authentication', Routes.CARD.AUTHENTICATION],
    ['onboarding', Routes.CARD.ONBOARDING.ROOT],
  ] as const)(
    'returns to Card %s after a CARD redirect',
    (cardScreen, expectedScreen) => {
      const { result } = renderHook(() =>
        useMoneySplashRedirect({
          type: MoneyPostOnboardingRedirectType.CARD,
          cardScreen,
        }),
      );

      act(() => result.current.redirectAfterSplash());

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.CARD.ROOT,
        {
          screen: Routes.CARD.HOME,
          params: { screen: expectedScreen },
        },
        { pop: true },
      );
      expect(mockInitiateDeposit).not.toHaveBeenCalled();
    },
  );

  it('starts the promised deposit and falls back to Money home on setup failure', () => {
    const preferredPaymentToken = {
      address: '0xabc' as const,
      chainId: '0x1' as const,
    };
    const launchedFrom = 'rewards' as ConfirmationLaunchSource;
    const { result } = renderHook(() =>
      useMoneySplashRedirect({
        type: MoneyPostOnboardingRedirectType.DEPOSIT,
        preferredPaymentToken,
        intent: 'convert',
        launchedFrom,
      }),
    );

    act(() => result.current.redirectAfterSplash());

    expect(mockInitiateDeposit).toHaveBeenCalledWith({
      preferredPaymentToken,
      intent: 'convert',
      launchedFrom,
      replaceConfirmation: true,
      onDepositSetupFailure: expect.any(Function),
    });

    const { onDepositSetupFailure } = mockInitiateDeposit.mock.calls[0][0] as {
      onDepositSetupFailure: () => void;
    };
    onDepositSetupFailure();

    expect(mockNavigateToMoneyHome).toHaveBeenCalledWith({
      skipFtueRedirect: true,
    });
  });

  it('resumes a deposit without a launch source when none was carried', () => {
    const { result } = renderHook(() =>
      useMoneySplashRedirect({
        type: MoneyPostOnboardingRedirectType.DEPOSIT,
        intent: 'convert',
      }),
    );

    act(() => result.current.redirectAfterSplash());

    expect(mockInitiateDeposit.mock.calls[0][0]).not.toHaveProperty(
      'launchedFrom',
    );
  });

  it('goes to Money home when there is no redirect', () => {
    const analyticsContext = {
      id: 'splash-entry',
      attribution: 'homescreen_balance_breakdown' as const,
    };
    const { result } = renderHook(() =>
      useMoneySplashRedirect(undefined, analyticsContext),
    );

    act(() => result.current.redirectAfterSplash());

    expect(mockNavigateToMoneyHome).toHaveBeenCalledWith({
      skipFtueRedirect: true,
      analyticsContext,
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockInitiateDeposit).not.toHaveBeenCalled();
  });
});
