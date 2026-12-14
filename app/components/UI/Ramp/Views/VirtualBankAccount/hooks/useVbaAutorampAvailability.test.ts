import { renderHook } from '@testing-library/react-hooks';
import { waitFor } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import type {
  NeoBankCurrencyAbility,
  NeoBankCustomerAbilities,
  NeoBankFiatAbilities,
} from '@metamask/ramps-controller';
import Engine from '../../../../../../core/Engine';
import Logger from '../../../../../../util/Logger';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { useVbaAutorampAvailability } from './useVbaAutorampAvailability';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../../../../core/Engine', () => ({
  context: { RampsController: { refreshCustomerAbilities: jest.fn() } },
}));
jest.mock('../../../../../../util/Logger', () => ({ error: jest.fn() }));
jest.mock('../../../../../../hooks/useNetworkTier');
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void) =>
    jest.requireActual('react').useEffect(effect, [effect]),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockRefreshCustomerAbilities = jest.mocked(
  Engine.context.RampsController.refreshCustomerAbilities,
);
const mockUseNetworkTier = jest.mocked(useNetworkTier);

const currencyAbility = (
  token: string,
  blockchain: string,
): NeoBankCurrencyAbility => ({
  currency: { type: 'Crypto', token, blockchain },
  flows: ['Onramp'],
  counterparts: [],
});

const abilitiesWith = (
  fiatDeposit: NeoBankFiatAbilities,
  currencies: NeoBankCurrencyAbility[],
): NeoBankCustomerAbilities => ({
  fiat_deposit: fiatDeposit,
  fiat_payout: {},
  currencies,
  blocking_abilities: {},
});

const EUR_RAILS: NeoBankFiatAbilities = { eur: { sepa: 'Active' } };
const BRL_RAILS: NeoBankFiatAbilities = {
  brl: { pix: 'Active', pix_thirdparty: 'Active' },
};

describe('useVbaAutorampAvailability', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSelector.mockReturnValue(null);
    mockUseNetworkTier.mockReturnValue('WIFI');
    mockRefreshCustomerAbilities.mockReturnValue(new Promise(() => undefined));
  });

  it('reports EUR unavailable when abilities lack USDC', () => {
    mockUseSelector.mockReturnValue(
      abilitiesWith(EUR_RAILS, [currencyAbility('mUSD', 'Monad')]),
    );

    const { result } = renderHook(() =>
      useVbaAutorampAvailability(true, 'EUR'),
    );

    expect(result.current).toEqual({ isLoading: false, isUnavailable: true });
    expect(mockRefreshCustomerAbilities).not.toHaveBeenCalled();
  });

  it('leaves BRL available when abilities lack USDC', () => {
    mockUseSelector.mockReturnValue(
      abilitiesWith(BRL_RAILS, [currencyAbility('mUSD', 'Monad')]),
    );

    const { result } = renderHook(() =>
      useVbaAutorampAvailability(true, 'BRL'),
    );

    expect(result.current).toEqual({ isLoading: false, isUnavailable: false });
  });

  it('reports EUR available when abilities offer USDC', () => {
    mockUseSelector.mockReturnValue(
      abilitiesWith(EUR_RAILS, [
        currencyAbility('mUSD', 'Monad'),
        currencyAbility('USDC', 'Monad'),
      ]),
    );

    const { result } = renderHook(() =>
      useVbaAutorampAvailability(true, 'EUR'),
    );

    expect(result.current).toEqual({ isLoading: false, isUnavailable: false });
  });

  it('fetches abilities once and reports loading while none are loaded', () => {
    const { result, rerender } = renderHook(() =>
      useVbaAutorampAvailability(true, 'EUR'),
    );
    rerender();

    expect(result.current).toEqual({ isLoading: true, isUnavailable: false });
    expect(mockRefreshCustomerAbilities).toHaveBeenCalledTimes(1);
  });

  it('stops loading and logs when the fetch fails', async () => {
    const error = new Error('abilities failed');
    mockRefreshCustomerAbilities.mockRejectedValue(error);

    const { result } = renderHook(() =>
      useVbaAutorampAvailability(true, 'EUR'),
    );

    await waitFor(() =>
      expect(result.current).toEqual({
        isLoading: false,
        isUnavailable: false,
      }),
    );
    expect(Logger.error).toHaveBeenCalledWith(error, expect.any(Object));
  });

  it.each([
    ['the caller does not need the check', false, 'EUR', 'WIFI'],
    ['no market resolves', true, undefined, 'WIFI'],
    ['the device is offline', true, 'EUR', 'NONE'],
  ] as const)(
    'does not fetch or load when %s',
    (_label, shouldCheck, currency, networkTier) => {
      mockUseNetworkTier.mockReturnValue(networkTier);

      const { result } = renderHook(() =>
        useVbaAutorampAvailability(shouldCheck, currency),
      );

      expect(result.current).toEqual({
        isLoading: false,
        isUnavailable: false,
      });
      expect(mockRefreshCustomerAbilities).not.toHaveBeenCalled();
    },
  );
});
