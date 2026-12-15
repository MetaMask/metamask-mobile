import {
  InitializationState,
  type ExchangeAccountStatusState,
} from '@metamask/perps-controller';

import I18n from '../../../../../../locales/i18n';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { usePerpsProviderBalance } from './usePerpsProviderBalance';

const ORIGINAL_LOCALE = I18n.locale;

const mockUsePerpsLiveAccount = jest.fn();
jest.mock('../../../../UI/Perps/hooks/stream/usePerpsLiveAccount', () => ({
  usePerpsLiveAccount: () => mockUsePerpsLiveAccount(),
}));

function runHook(
  perpsBalances: Record<
    string,
    { lastUpdated: number; totalBalance: string; unrealizedPnl: string }
  >,
  {
    exchangeAccountStatuses = {},
    initializationState = InitializationState.Initialized,
  }: {
    exchangeAccountStatuses?: { lighter?: ExchangeAccountStatusState };
    initializationState?: InitializationState;
  } = {},
) {
  return renderHookWithProvider(() => usePerpsProviderBalance(), {
    state: {
      engine: {
        backgroundState: {
          ...backgroundState,
          PerpsController: {
            ...backgroundState.PerpsController,
            exchangeAccountStatuses,
            initializationState,
            perpsBalances,
          },
        },
      },
    },
  });
}

describe('usePerpsProviderBalance', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockUsePerpsLiveAccount.mockReturnValue({
      account: { totalBalance: '50.389' },
      isInitialLoading: false,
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

  it('returns loading status instead of zero while the controller balance loads', () => {
    const { result } = runHook(
      {},
      {
        exchangeAccountStatuses: {
          lighter: { accountAddress: '0xabc', status: 'loading' },
        },
      },
    );

    expect(result.current.lighter).toStrictEqual({
      formatted: undefined,
      status: 'loading',
    });
  });

  it('returns unavailable status instead of zero when Lighter status is error', () => {
    const { result } = runHook(
      {},
      {
        exchangeAccountStatuses: {
          lighter: {
            accountAddress: '0xabc',
            error: 'PROVIDER_NOT_FOUND',
            status: 'error',
          },
        },
      },
    );

    expect(result.current.lighter).toStrictEqual({
      formatted: undefined,
      status: 'unavailable',
    });
  });

  it('returns unavailable status when Lighter status is ready without a balance', () => {
    const { result } = runHook(
      {},
      {
        exchangeAccountStatuses: {
          lighter: {
            accountAddress: '0xabc',
            registered: false,
            status: 'ready',
            updatedAt: 1,
          },
        },
      },
    );

    expect(result.current.lighter).toStrictEqual({
      formatted: undefined,
      status: 'unavailable',
    });
  });

  it('returns unavailable status when PerpsController initialization failed', () => {
    const { result } = runHook(
      {},
      {
        initializationState: InitializationState.Failed,
      },
    );

    expect(result.current.lighter).toStrictEqual({
      formatted: undefined,
      status: 'unavailable',
    });
  });
});
