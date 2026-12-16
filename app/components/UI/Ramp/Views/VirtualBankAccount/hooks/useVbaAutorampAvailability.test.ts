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
import { hasDestinationDelegation } from '../autorampDelegation';
import { useVbaAutorampAvailability } from './useVbaAutorampAvailability';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../../../../core/Engine', () => ({
  context: { RampsController: { refreshCustomerAbilities: jest.fn() } },
}));
jest.mock('../../../../../../util/Logger', () => ({ error: jest.fn() }));
jest.mock('../../../../../../hooks/useNetworkTier');
jest.mock('../autorampDelegation', () => ({
  hasDestinationDelegation: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void) =>
    jest.requireActual('react').useEffect(effect, [effect]),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockRefreshCustomerAbilities = jest.mocked(
  Engine.context.RampsController.refreshCustomerAbilities,
);
const mockUseNetworkTier = jest.mocked(useNetworkTier);
const mockHasDestinationDelegation = jest.mocked(hasDestinationDelegation);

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
    mockHasDestinationDelegation.mockImplementation(
      (destination) => destination.token.toLowerCase() === 'musd',
    );
  });

  it('reports EUR unavailable when the delegation does not cover the destination', () => {
    mockUseSelector.mockReturnValue(
      abilitiesWith(EUR_RAILS, [currencyAbility('USDC', 'Monad')]),
    );

    const { result } = renderHook(() =>
      useVbaAutorampAvailability(true, 'EUR'),
    );

    expect(result.current).toEqual({ isLoading: false, isUnavailable: true });
    expect(mockHasDestinationDelegation).toHaveBeenCalledWith({
      token: 'USDC',
      blockchain: 'Monad',
    });
    expect(mockRefreshCustomerAbilities).not.toHaveBeenCalled();
  });

  it('reports EUR unavailable when abilities lack USDC', () => {
    mockHasDestinationDelegation.mockReturnValue(true);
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

  it('reports EUR available when the delegation covers a destination abilities offer', () => {
    mockHasDestinationDelegation.mockReturnValue(true);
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
    mockHasDestinationDelegation.mockReturnValue(true);
    const { result, rerender } = renderHook(() =>
      useVbaAutorampAvailability(true, 'EUR'),
    );
    rerender();

    expect(result.current).toEqual({ isLoading: true, isUnavailable: false });
    expect(mockRefreshCustomerAbilities).toHaveBeenCalledTimes(1);
  });

  it('stops loading and logs when the fetch fails', async () => {
    mockHasDestinationDelegation.mockReturnValue(true);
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
    ['the caller does not need the check', false, 'EUR', 'WIFI', false],
    ['no market resolves', true, undefined, 'WIFI', false],
    ['the device is offline', true, 'EUR', 'NONE', true],
  ] as const)(
    'does not fetch when %s',
    (_label, shouldCheck, currency, networkTier, isUnavailable) => {
      mockUseNetworkTier.mockReturnValue(networkTier);

      const { result } = renderHook(() =>
        useVbaAutorampAvailability(shouldCheck, currency),
      );

      expect(result.current).toEqual({
        isLoading: false,
        isUnavailable,
      });
      expect(mockRefreshCustomerAbilities).not.toHaveBeenCalled();
    },
  );
});
