import { renderHook } from '@testing-library/react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import Engine from '../../../../../core/Engine';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { selectUsableVbaAutoramp } from '../../../../../selectors/rampsController';
import { selectVbaOfframpMarket } from '../VirtualBankAccount/vbaMarket';
import { useLoadBankWithdrawState } from './useLoadBankWithdrawState';

jest.mock('../../../../../core/Engine', () => ({
  context: { RampsController: { loadWithdrawalState: jest.fn() } },
}));
jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn((effect: () => void) => effect()),
}));
jest.mock('../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(() => null),
}));
jest.mock('../../../../../util/Logger', () => ({ error: jest.fn() }));

const usdMarket = { currency: 'USD', regions: ['US'] };
const load = jest.mocked(Engine.context.RampsController.loadWithdrawalState);

const givenState = (
  overrides: { market?: typeof usdMarket; vba?: object } = {},
) => {
  // An explicit undefined must stay undefined, so no default parameters.
  const market = 'market' in overrides ? overrides.market : usdMarket;
  const vba = 'vba' in overrides ? overrides.vba : { id: 'vba-1' };
  jest.mocked(useSelector).mockImplementation((selector: unknown) => {
    if (selector === selectVbaOfframpMarket) return market;
    if (selector === selectUsableVbaAutoramp) return vba;
    return undefined;
  });
};

describe('useLoadBankWithdrawState', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    load.mockResolvedValue({ skipped: false, failed: [] });
    jest.mocked(useNetworkTier).mockReturnValue(null);
  });

  it('loads the withdraw state for the market currency on focus', () => {
    givenState();

    renderHook(() => useLoadBankWithdrawState());

    expect(useFocusEffect).toHaveBeenCalled();
    expect(load).toHaveBeenCalledWith({ payoutCurrencies: ['USD'] });
  });

  it('loads nothing when no open market serves the user', () => {
    givenState({ market: undefined });

    renderHook(() => useLoadBankWithdrawState());

    expect(load).not.toHaveBeenCalled();
  });

  it('loads nothing for a user without a VBA', () => {
    givenState({ vba: undefined });

    renderHook(() => useLoadBankWithdrawState());

    expect(load).not.toHaveBeenCalled();
  });

  it('loads nothing while the network is known to be offline', () => {
    givenState();
    jest.mocked(useNetworkTier).mockReturnValue('NONE');

    renderHook(() => useLoadBankWithdrawState());

    expect(load).not.toHaveBeenCalled();
  });
});
