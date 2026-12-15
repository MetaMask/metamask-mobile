import reducer, {
  initialState,
  setSelectedSourceChainIds,
} from '../core/redux/slices/bridge';
import { initialState as mockRootState } from '../components/UI/Bridge/_mocks_/initialState';
import { selectConfirmationAssetsWithBalanceByAccountGroupId } from '../components/Views/confirmations/selectors/assets';
import { renderHookWithProvider } from '../util/test/renderWithProvider';
import { usePayTokens } from './usePayTokens';

jest.mock('react-native-device-info', () => ({
  getVersion: () => '8.23.0',
}));

jest.mock('../components/Views/confirmations/selectors/assets', () => ({
  ...jest.requireActual('../components/Views/confirmations/selectors/assets'),
  selectConfirmationAssetsWithBalanceByAccountGroupId: jest.fn(),
}));

const solanaChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

const makeAsset = (chainId: string, fiatBalance: number) => ({
  assetId: `${chainId}/token`,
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
  key: chainId,
  sortKey: fiatBalance,
});

describe('usePayTokens', () => {
  beforeEach(() => {
    jest
      .mocked(selectConfirmationAssetsWithBalanceByAccountGroupId)
      .mockReturnValue([
        makeAsset('0x1', 3),
        makeAsset(solanaChainId, 2),
        makeAsset('0x999', 1),
      ]);
  });

  it('returns held tokens on the selected EVM and Solana source chains', () => {
    const state = {
      ...mockRootState,
      bridge: reducer(
        initialState,
        setSelectedSourceChainIds(['0x1', solanaChainId]),
      ),
    };

    const { result } = renderHookWithProvider(usePayTokens, { state });

    expect(result.current.map((token) => token.chainId)).toEqual([
      '0x1',
      solanaChainId,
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
