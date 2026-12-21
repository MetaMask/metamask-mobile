import {
  AutorampStatus,
  type AutorampAccount,
} from '@metamask/ramps-controller';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  openBankWithdrawEntry,
  selectBankWithdrawEntryVisibility,
} from './bankWithdrawEntry';
import { BankWithdrawRoutes } from './routes';

const usdMarket = { currency: 'USD' as const, regions: ['US'] };
const usableAutoramp: AutorampAccount = {
  id: 'autoramp-1',
  customerId: 'customer-1',
  walletAddress: '0x1',
  status: AutorampStatus.Approved,
  lastSeenStatus: AutorampStatus.Approved,
  updatedAt: 0,
};

describe('selectBankWithdrawEntryVisibility', () => {
  it('is enabled when the market serving the user is open and they have a VBA', () => {
    expect(
      selectBankWithdrawEntryVisibility.resultFunc(usdMarket, usableAutoramp),
    ).toBe('enabled');
  });

  it('is coming soon when no open market serves the user', () => {
    expect(
      selectBankWithdrawEntryVisibility.resultFunc(undefined, usableAutoramp),
    ).toBe('coming-soon');
  });

  it('is coming soon when the user has no VBA', () => {
    expect(
      selectBankWithdrawEntryVisibility.resultFunc(usdMarket, undefined),
    ).toBe('coming-soon');
  });
});

describe('openBankWithdrawEntry', () => {
  it('opens the withdraw stack at the saved accounts for the user’s own account', () => {
    const navigate = jest.fn();

    openBankWithdrawEntry({ navigate } as unknown as AppNavigationProp);

    expect(navigate).toHaveBeenCalledWith(Routes.RAMP.BANK_WITHDRAW, {
      screen: BankWithdrawRoutes.ACCOUNTS,
      params: { recipient: 'own' },
    });
  });
});
