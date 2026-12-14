import { type AccountState } from '@metamask/perps-controller';

import I18n from '../../../../../../locales/i18n';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { useLighterAccountState } from '../../hooks/pay/useLighterAccountState';
import { usePerpsProviderBalance } from './usePerpsProviderBalance';

const ORIGINAL_LOCALE = I18n.locale;

const mockUsePerpsLiveAccount = jest.fn();
jest.mock('../../../../UI/Perps/hooks/stream/usePerpsLiveAccount', () => ({
  usePerpsLiveAccount: () => mockUsePerpsLiveAccount(),
}));
jest.mock('../../hooks/pay/useLighterAccountState');

function runHook(
  perpsBalances: Record<
    string,
    { lastUpdated: number; totalBalance: string; unrealizedPnl: string }
  >,
) {
  return renderHookWithProvider(() => usePerpsProviderBalance(), {
    state: {
      engine: {
        backgroundState: {
          ...backgroundState,
          PerpsController: {
            ...backgroundState.PerpsController,
            perpsBalances,
          },
        },
      },
    },
  });
}

describe('usePerpsProviderBalance', () => {
  const mockUseLighterAccountState = jest.mocked(useLighterAccountState);

  beforeEach(() => {
    jest.resetAllMocks();
    mockUsePerpsLiveAccount.mockReturnValue({
      account: { totalBalance: '50.389' },
      isInitialLoading: false,
    });
    mockUseLighterAccountState.mockReturnValue({
      accountState: undefined,
      error: undefined,
      status: 'idle',
    });
  });

  afterEach(() => {
    I18n.locale = ORIGINAL_LOCALE;
  });

  it('formats balances with the app locale fiat formatter', () => {
    I18n.locale = 'de-DE';

    const { result } = runHook({
      lighter: { totalBalance: '12.349', unrealizedPnl: '0', lastUpdated: 1 },
    });

    expect(result.current).toStrictEqual({
      hyperliquid: { formatted: '$50,38', status: 'loaded' },
      lighter: { formatted: '$12,34', status: 'loaded' },
    });
  });

  it('uses the controller balance for Lighter without enabling the fallback', () => {
    mockUseLighterAccountState.mockReturnValue({
      accountState: { totalBalance: '7' } as AccountState,
      error: undefined,
      status: 'ready',
    });

    const { result } = runHook({
      lighter: { lastUpdated: 1, totalBalance: '12.349', unrealizedPnl: '0' },
    });

    expect(result.current).toStrictEqual({
      hyperliquid: { formatted: '$50.38', status: 'loaded' },
      lighter: { formatted: '$12.34', status: 'loaded' },
    });
    expect(mockUseLighterAccountState).toHaveBeenCalledWith({
      enabled: false,
    });
  });

  it('falls back to PerpsController:getAccountState when perpsBalances has no Lighter entry', () => {
    mockUseLighterAccountState.mockReturnValue({
      accountState: { totalBalance: '7.579' } as AccountState,
      error: undefined,
      status: 'ready',
    });

    const { result } = runHook({});

    expect(result.current.lighter).toStrictEqual({
      formatted: '$7.57',
      status: 'loaded',
    });
    expect(mockUseLighterAccountState).toHaveBeenCalledWith({
      enabled: true,
    });
  });

  it('returns loading status instead of zero while the fallback balance loads', () => {
    mockUseLighterAccountState.mockReturnValue({
      accountState: undefined,
      error: undefined,
      status: 'loading',
    });

    const { result } = runHook({});

    expect(result.current.lighter).toStrictEqual({
      formatted: undefined,
      status: 'loading',
    });
  });

  it.each(['unavailable', 'error'] as const)(
    'returns unavailable status instead of zero when Lighter state is %s',
    (status) => {
      mockUseLighterAccountState.mockReturnValue({
        accountState: undefined,
        error: new Error(status),
        status,
      });

      const { result } = runHook({});

      expect(result.current.lighter).toStrictEqual({
        formatted: undefined,
        status: 'unavailable',
      });
    },
  );
});
