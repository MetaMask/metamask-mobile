import reducer, {
  initialState,
  setSelectedSourceChainIds,
} from '../core/redux/slices/bridge';
import { initialState as mockRootState } from '../components/UI/Bridge/_mocks_/initialState';
import { selectSelectedSourceCaipChainIds } from './payTokens';

jest.mock('react-native-device-info', () => ({
  getVersion: () => '8.23.0',
}));

describe('selectSelectedSourceCaipChainIds', () => {
  it('returns selected EVM and Solana chains in CAIP format', () => {
    const solanaChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
    const state = {
      ...mockRootState,
      bridge: reducer(
        initialState,
        setSelectedSourceChainIds(['0x1', solanaChainId]),
      ),
    };

    expect(selectSelectedSourceCaipChainIds(state)).toEqual([
      'eip155:1',
      solanaChainId,
    ]);
  });

  it('returns enabled source chains in CAIP format when no chains are selected', () => {
    const state = { ...mockRootState, bridge: initialState };

    expect(selectSelectedSourceCaipChainIds(state)).toContain('eip155:1');
  });
});
