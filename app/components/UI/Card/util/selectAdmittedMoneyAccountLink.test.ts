import { QueryClient } from '@tanstack/react-query';

import Engine from '../../../../core/Engine';
import { MoneyAccountApiDataServiceQueryKeys } from '../../Money/queryKeys';
import { selectAdmittedMoneyAccountLink } from './selectAdmittedMoneyAccountLink';

jest.mock('../../../../core/Engine', () => ({
  controllerMessenger: {
    call: jest.fn(),
  },
}));

const fetchPositions = Engine.controllerMessenger.call as jest.Mock;
const ADDRESS = '0x000000000000000000000000000000000000dEaD';
const STANDARD = '0x1111111111111111111111111111111111111111';
const PREMIUM = '0x2222222222222222222222222222222222222222';

const positionsKey = [
  MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
  ADDRESS.toLowerCase(),
];

describe('selectAdmittedMoneyAccountLink', () => {
  beforeEach(() => {
    fetchPositions.mockReset();
  });

  it('stays on one token when admission is closed', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(positionsKey, {
      positions: [{ vault_address: PREMIUM, current_value_usd: '4' }],
    });

    await expect(
      selectAdmittedMoneyAccountLink({
        address: ADDRESS,
        queryClient,
        baseVaultAddress: STANDARD,
        premiumVaultAddress: PREMIUM,
        resolveCardOrangeWork: async (): Promise<boolean> => false,
      }),
    ).resolves.toEqual({ kind: 'single' });
    expect(fetchPositions).not.toHaveBeenCalled();
  });

  it('defers when an admitted positions fetch fails', async () => {
    fetchPositions.mockRejectedValue(new Error('positions down'));

    await expect(
      selectAdmittedMoneyAccountLink({
        address: ADDRESS,
        queryClient: new QueryClient(),
        baseVaultAddress: STANDARD,
        premiumVaultAddress: PREMIUM,
        resolveCardOrangeWork: async (): Promise<boolean> => true,
      }),
    ).resolves.toEqual({ kind: 'defer', reason: 'positions_unavailable' });
  });

  it('defers when both cached vaults hold funds', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(positionsKey, {
      positions: [
        { vault_address: STANDARD, current_value_usd: '1' },
        { vault_address: PREMIUM, current_value_usd: '2' },
      ],
    });

    await expect(
      selectAdmittedMoneyAccountLink({
        address: ADDRESS,
        queryClient,
        baseVaultAddress: STANDARD,
        premiumVaultAddress: PREMIUM,
        resolveCardOrangeWork: async (): Promise<boolean> => true,
      }),
    ).resolves.toEqual({ kind: 'defer', reason: 'both_funded' });
    expect(fetchPositions).not.toHaveBeenCalled();
  });
});
