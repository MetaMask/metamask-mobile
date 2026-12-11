import { renderHook } from '@testing-library/react-native';
import { useRefreshTokens } from '../../../Tokens/hooks/useRefreshTokens';
import { useWalletHomeOnboardingBalanceRefreshEffect } from './useWalletHomeOnboardingBalanceRefreshEffect';

jest.mock('../../../Tokens/hooks/useRefreshTokens', () => ({
  useRefreshTokens: jest.fn(),
}));

describe('useWalletHomeOnboardingBalanceRefreshEffect', () => {
  const mockRefresh = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useRefreshTokens).mockReturnValue({
      refresh: mockRefresh,
    });
  });

  it('does not refresh when disabled', () => {
    renderHook(() =>
      useWalletHomeOnboardingBalanceRefreshEffect({
        enabled: false,
      }),
    );

    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('refreshes once when enabled', () => {
    const { rerender } = renderHook(
      (
        props: Parameters<
          typeof useWalletHomeOnboardingBalanceRefreshEffect
        >[0],
      ) => useWalletHomeOnboardingBalanceRefreshEffect(props),
      {
        initialProps: {
          enabled: true,
        },
      },
    );

    expect(mockRefresh).toHaveBeenCalledTimes(1);

    rerender({
      enabled: true,
    });

    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('refreshes once when enabled after an initial disabled render', () => {
    const { rerender } = renderHook(
      (
        props: Parameters<
          typeof useWalletHomeOnboardingBalanceRefreshEffect
        >[0],
      ) => useWalletHomeOnboardingBalanceRefreshEffect(props),
      {
        initialProps: {
          enabled: false,
        },
      },
    );

    rerender({
      enabled: true,
    });

    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });
});
