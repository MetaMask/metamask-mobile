import { SolScope } from '@metamask/keyring-api';
import { renderHookWithProvider } from '../../../../util/test/renderWithProvider';
import { selectPackPartnerInternalAccount } from '../providers/pack-partner/selectors/account';
import { usePackSettlementBalance } from './usePackSettlementBalance';

jest.mock('../providers/pack-partner/selectors/account', () => ({
  selectPackPartnerInternalAccount: jest.fn(() => ({ id: 'devnet-account' })),
}));

describe('usePackSettlementBalance', () => {
  it('uses the pack’s exact mint and signing account on devnet', () => {
    const assetId =
      'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1/token:Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr';
    const { result } = renderHookWithProvider(
      () => usePackSettlementBalance(assetId),
      {
        state: {
          engine: {
            backgroundState: {
              AssetsController: {
                assetsBalance: {
                  'devnet-account': { [assetId]: { amount: '24.999999' } },
                  'another-account': { [assetId]: { amount: '100' } },
                },
              },
            },
          },
        },
      },
    );

    expect(selectPackPartnerInternalAccount).toHaveBeenCalledWith(
      expect.anything(),
      SolScope.Devnet,
    );
    expect(result.current).toBe(24999999n);
  });
});
