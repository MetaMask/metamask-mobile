import reducer, {
  initialState,
  setSelectedSourceChainIds,
} from '../core/redux/slices/bridge';
import { initialState as mockRootState } from '../components/UI/Bridge/_mocks_/initialState';
import { selectConfirmationAssetsWithBalanceByAccountGroupId } from '../components/Views/confirmations/selectors/assets';
import { renderHookWithProvider } from '../util/test/renderWithProvider';
import { usePayTokens } from './usePayTokens';
import type { CaipAssetType } from '@metamask/utils';

jest.mock('react-native-device-info', () => ({
  getVersion: () => '8.23.0',
}));

jest.mock('../components/Views/confirmations/selectors/assets', () => ({
  ...jest.requireActual('../components/Views/confirmations/selectors/assets'),
  selectConfirmationAssetsWithBalanceByAccountGroupId: jest.fn(),
}));

const solanaChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

const makeAsset = (
  chainId: string,
  caipAssetId: CaipAssetType,
  fiatBalance?: number,
) => ({
  assetId: `${chainId}/token`,
  caipAssetId,
  chainId,
  address: '0x123',
  symbol: 'TOKEN',
  name: 'Token',
  decimals: 6,
  image: '',
  logo: undefined,
  isETH: false,
  balance: '1',
  balanceInSelectedCurrencyAmount: fiatBalance,
  balanceInSelectedCurrency:
    fiatBalance === undefined ? undefined : `CA$${fiatBalance}`,
  key: chainId,
  sortKey: fiatBalance ?? 0,
});

describe('usePayTokens', () => {
  beforeEach(() => {
    jest
      .mocked(selectConfirmationAssetsWithBalanceByAccountGroupId)
      .mockReturnValue([
        makeAsset('0x1', 'eip155:1/erc20:0x123', 3),
        makeAsset(solanaChainId, `${solanaChainId}/token:example`),
        makeAsset('0x999', 'eip155:2457/erc20:0x123', 1),
        makeAsset('0x1', 'eip155:1/erc721:0x456'),
      ]);
  });

  it('includes held tokens without a fiat balance on eligible source chains', () => {
    const state = {
      ...mockRootState,
      bridge: reducer(
        initialState,
        setSelectedSourceChainIds(['0x1', solanaChainId]),
      ),
    };

    const { result } = renderHookWithProvider(usePayTokens, { state });

    expect(result.current).toEqual([
      expect.objectContaining({ chainId: '0x1', balanceFiat: 'CA$3' }),
      expect.objectContaining({
        chainId: solanaChainId,
        balanceFiat: undefined,
      }),
    ]);
  });

  it('filters to enabled Bridge source chains when no chains are selected', () => {
    const state = { ...mockRootState, bridge: initialState };

    const { result } = renderHookWithProvider(usePayTokens, { state });

    const chainIds = result.current.map((token) => token.chainId);
    expect(chainIds).toContain('0x1');
    expect(chainIds).not.toContain('0x999');
  });
});
