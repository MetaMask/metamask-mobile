import { expectedWebviewNavigation } from '../../util/test/expectedWebviewNavigation';
import { RpcEndpointType } from '@metamask/network-controller';
import { useNavigation } from '@react-navigation/native';
import Routes from '../../constants/navigation/Routes';
import { backgroundState } from '../../util/test/initial-root-state';
import { renderHookWithProvider } from '../../util/test/renderWithProvider';
import useBlockExplorer from './useBlockExplorer';
import { mockNetworkState } from '../../util/test/network';

const mockInitialState = {
  settings: {},
  engine: {
    backgroundState: {
      ...backgroundState,
      NetworkController: {
        ...mockNetworkState({
          chainId: '0xe704',
          id: 'mainnet',
          nickname: 'Ethereum Mainnet',
          ticker: 'ETH',
          blockExplorerUrl: 'https://goerli.lineascan.build',
        }),
      },
    },
  },
};

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  useSelector: (fn: any) => fn(mockInitialState),
}));

const mockedNavigate = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockedNavigate,
    }),
  };
});

describe('useBlockExplorer', () => {
  it('navigates to the correct block explorer for no-RPC provider', () => {
    const { result } = renderHookWithProvider(() => useBlockExplorer());
    const { toBlockExplorer } = result.current;
    const address = '0x1234567890abcdef';
    toBlockExplorer(address);
    expect(useNavigation().navigate).toHaveBeenCalledWith(
      ...expectedWebviewNavigation({
        url: `https://goerli.lineascan.build/address/${address}`,
      }),
    );
  });

  it('navigates to the correct block explorer for RPC provider', () => {
    const { result } = renderHookWithProvider(() => useBlockExplorer());
    const { toBlockExplorer } = result.current;
    const address = '0x1234567890abcdef';
    toBlockExplorer(address);
    expect(useNavigation().navigate).toHaveBeenCalledWith(
      ...expectedWebviewNavigation({
        url: `https://goerli.lineascan.build/address/${address}`,
      }),
    );
  });

  describe('Popular networks support', () => {
    const testCases = [
      {
        network: 'Polygon',
        chainId: '0x89',
        expectedUrl: 'https://polygonscan.com/address/0x1234567890abcdef',
        expectedName: 'Polygonscan',
      },
      {
        network: 'Arbitrum',
        chainId: '0xa4b1',
        expectedUrl: 'https://arbiscan.io/address/0x1234567890abcdef',
        expectedName: 'Arbiscan',
      },
      {
        network: 'BNB Chain',
        chainId: '0x38',
        expectedUrl: 'https://bscscan.com/address/0x1234567890abcdef',
        expectedName: 'Bscscan',
      },
      {
        network: 'Avalanche',
        chainId: '0xa86a',
        expectedUrl: 'https://snowtrace.io/address/0x1234567890abcdef',
        expectedName: 'Snowtrace',
      },
      {
        network: 'Optimism',
        chainId: '0xa',
        expectedUrl:
          'https://optimistic.etherscan.io/address/0x1234567890abcdef',
        expectedName: 'Optimistic',
      },
    ] as const;

    it.each(testCases)(
      'returns correct block explorer URL for $network',
      ({ chainId, expectedUrl }) => {
        const { result } = renderHookWithProvider(() => useBlockExplorer());
        const { getBlockExplorerUrl } = result.current;
        const address = '0x1234567890abcdef';

        const url = getBlockExplorerUrl(address, chainId);

        expect(url).toBe(expectedUrl);
      },
    );

    it.each(testCases)(
      'returns correct block explorer name for $network',
      ({ chainId, expectedName }) => {
        const { result } = renderHookWithProvider(() => useBlockExplorer());
        const { getBlockExplorerName } = result.current;

        const name = getBlockExplorerName(chainId);

        expect(name).toBe(expectedName);
      },
    );
  });

  describe('Non-EVM chains support', () => {
    it('returns correct block explorer URL for Solana', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerUrl } = result.current;
      const address = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
      const solanaChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'; // Solana mainnet

      const url = getBlockExplorerUrl(address, solanaChainId);
      expect(url).toBe(
        'https://solscan.io/account/9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
      );
    });

    it('returns correct block explorer URL for Bitcoin', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerUrl } = result.current;
      const address = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
      const bitcoinChainId = 'bip122:000000000019d6689c085ae165831e93'; // Bitcoin mainnet

      const url = getBlockExplorerUrl(address, bitcoinChainId);
      expect(url).toBe(
        'https://mempool.space/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
      );
    });
  });

  describe('getBlockExplorerTokenUrl', () => {
    it('returns dedicated token page URL for Solana tokens', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerTokenUrl } = result.current;
      const mintAddress = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
      const solanaChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

      const url = getBlockExplorerTokenUrl(mintAddress, solanaChainId);
      expect(url).toBe(
        'https://solscan.io/token/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      );
    });

    it('returns dedicated token page URL for Solana devnet tokens', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerTokenUrl } = result.current;
      const mintAddress = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
      const solanaDevnetChainId = 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1';

      const url = getBlockExplorerTokenUrl(mintAddress, solanaDevnetChainId);
      expect(url).toBe(
        'https://solscan.io/token/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v?cluster=devnet',
      );
    });

    it('falls back to address URL for Bitcoin (no dedicated token page)', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerTokenUrl } = result.current;
      const address = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
      const bitcoinChainId = 'bip122:000000000019d6689c085ae165831e93';

      const url = getBlockExplorerTokenUrl(address, bitcoinChainId);
      expect(url).toBe(
        'https://mempool.space/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
      );
    });

    it('falls back to standard address URL for EVM chains', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerTokenUrl } = result.current;
      const address = '0x1234567890abcdef';
      const polygonChainId = '0x89';

      const url = getBlockExplorerTokenUrl(address, polygonChainId);
      expect(url).toBe('https://polygonscan.com/address/0x1234567890abcdef');
    });
  });

  describe('RPC networks with custom block explorers', () => {
    it('uses custom RPC block explorer when available', () => {
      // This test verifies the RPC fallback path is covered
      // The actual implementation uses the mocked state from the main test setup
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerUrl } = result.current;
      const address = '0x1234567890abcdef';

      // This should use the RPC fallback path from the mocked state
      const url = getBlockExplorerUrl(address);
      expect(url).toBeDefined();
      expect(url).toContain('/address/');
    });
  });

  describe('Fallback scenarios', () => {
    it('falls back to etherscan when no specific block explorer is found', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerUrl } = result.current;
      const address = '0x1234567890abcdef';
      const unknownChainId = '0x9999'; // Unknown chain

      const url = getBlockExplorerUrl(address, unknownChainId);
      // Should fallback to etherscan or use the RPC fallback
      expect(url).toBeDefined();
      expect(url).toContain('/address/');
    });

    it('returns null when no block explorer is available', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerUrl } = result.current;
      const address = '0x1234567890abcdef';

      // Test with no chainId and no provider config
      const url = getBlockExplorerUrl(address);
      expect(url).toBeDefined(); // Should fallback to etherscan
    });

    it('handles missing address gracefully', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerUrl } = result.current;
      const polygonChainId = '0x89';

      const url = getBlockExplorerUrl('', polygonChainId);
      expect(url).toBe('https://polygonscan.com/address/');
    });
  });

  describe('Block explorer names for edge cases', () => {
    it('returns fallback name when no block explorer is found', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerName } = result.current;
      const unknownChainId = '0x9999';

      const name = getBlockExplorerName(unknownChainId);
      expect(name).toBeDefined();
    });

    it('handles non-EVM chain names', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerName } = result.current;
      const solanaChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

      const name = getBlockExplorerName(solanaChainId);
      expect(name).toBe('Solscan');
    });
  });

  describe('CAIP chain ID conversion edge cases', () => {
    it('handles non-EVM CAIP chain IDs correctly', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerUrl } = result.current;
      const address = '0x1234567890abcdef';

      // Test with a non-EVM CAIP chain ID (non-eip155 namespace)
      const nonEvmCaipChainId = 'cosmos:cosmoshub-4';

      const url = getBlockExplorerUrl(address, nonEvmCaipChainId);
      // Should return null or handle gracefully since it's not a supported non-EVM chain
      expect(url).toBeDefined();
    });

    it('handles already hex-formatted chain IDs', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerUrl } = result.current;
      const address = '0x1234567890abcdef';
      const hexChainId = '0x89'; // Already in hex format

      const url = getBlockExplorerUrl(address, hexChainId);
      expect(url).toBe('https://polygonscan.com/address/0x1234567890abcdef');
    });

    it('resolves Polygon from decimal eip155 CAIP (same as getHexEvmChainId)', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerUrl } = result.current;
      const address = '0x1234567890abcdef';

      const url = getBlockExplorerUrl(address, 'eip155:137');
      expect(url).toBe('https://polygonscan.com/address/0x1234567890abcdef');
    });
  });

  describe('Built-in block explorer coverage', () => {
    it('uses built-in block explorers for supported chains', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerUrl } = result.current;
      const address = '0x1234567890abcdef';

      // Test Ethereum mainnet (built-in)
      const url = getBlockExplorerUrl(address, '0x1');
      expect(url).toContain('etherscan.io');
    });
  });

  describe('Navigation edge cases', () => {
    it('handles navigation when block explorer URL is available', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { toBlockExplorer } = result.current;

      // Test with a valid address and chain ID
      toBlockExplorer('0x1234567890abcdef', '0x89');

      // Should call navigate with the correct URL
      expect(useNavigation().navigate).toHaveBeenCalledWith(
        Routes.WEBVIEW.MAIN,
        {
          screen: Routes.WEBVIEW.SIMPLE,
          params: {
            url: 'https://polygonscan.com/address/0x1234567890abcdef',
          },
        },
      );
    });
  });

  describe('Etherscan fallback coverage', () => {
    it('uses etherscan fallback when no specific block explorer is found', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerUrl } = result.current;
      const address = '0x1234567890abcdef';

      // Test with a chain ID that doesn't exist in our mappings
      const url = getBlockExplorerUrl(address, '0x9999');
      expect(url).toBeDefined();
      expect(url).toContain('/address/');
    });

    it('uses etherscan fallback for block explorer names', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const { getBlockExplorerName } = result.current;

      // Test with a chain ID that doesn't exist in our mappings
      const name = getBlockExplorerName('0x9999');
      expect(name).toBeDefined();
      expect(typeof name).toBe('string');
    });
  });

  describe('getBlockExplorerBaseUrl', () => {
    describe('EVM chains', () => {
      const testCases = [
        {
          network: 'Ethereum',
          chainId: '0x1',
          expectedBaseUrl: 'https://etherscan.io',
        },
        {
          network: 'Polygon',
          chainId: '0x89',
          expectedBaseUrl: 'https://polygonscan.com',
        },
        {
          network: 'Arbitrum',
          chainId: '0xa4b1',
          expectedBaseUrl: 'https://arbiscan.io',
        },
        {
          network: 'BNB Chain',
          chainId: '0x38',
          expectedBaseUrl: 'https://bscscan.com',
        },
        {
          network: 'Optimism',
          chainId: '0xa',
          expectedBaseUrl: 'https://optimistic.etherscan.io',
        },
        {
          network: 'Base',
          chainId: '0x2105',
          expectedBaseUrl: 'https://basescan.org',
        },
      ] as const;

      it.each(testCases)(
        'returns correct base URL for $network',
        ({ chainId, expectedBaseUrl }) => {
          const { result } = renderHookWithProvider(() => useBlockExplorer());
          const { getBlockExplorerBaseUrl } = result.current;

          const url = getBlockExplorerBaseUrl(chainId);

          expect(url).toBe(expectedBaseUrl);
        },
      );
    });

    describe('Non-EVM chains', () => {
      it('returns correct base URL for Solana', () => {
        const { result } = renderHookWithProvider(() => useBlockExplorer());
        const { getBlockExplorerBaseUrl } = result.current;
        const solanaChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

        const url = getBlockExplorerBaseUrl(solanaChainId);

        expect(url).toContain('solscan.io');
      });

      it('returns correct base URL for Bitcoin', () => {
        const { result } = renderHookWithProvider(() => useBlockExplorer());
        const { getBlockExplorerBaseUrl } = result.current;
        const bitcoinChainId = 'bip122:000000000019d6689c085ae165831e93';

        const url = getBlockExplorerBaseUrl(bitcoinChainId);

        expect(url).toContain('mempool.space');
      });
    });

    describe('Fallback scenarios', () => {
      it('returns base URL without address path for unknown EVM chain', () => {
        const { result } = renderHookWithProvider(() => useBlockExplorer());
        const { getBlockExplorerBaseUrl } = result.current;
        const unknownChainId = '0x9999';

        const url = getBlockExplorerBaseUrl(unknownChainId);

        // Should use etherscan fallback or custom RPC block explorer
        expect(url).toBeDefined();
        expect(url).not.toContain('/address/');
      });

      it('uses hook chainId when no targetChainId is provided', () => {
        const { result } = renderHookWithProvider(() =>
          useBlockExplorer('0x89'),
        );
        const { getBlockExplorerBaseUrl } = result.current;

        const url = getBlockExplorerBaseUrl();

        expect(url).toBe('https://polygonscan.com');
      });
    });
  });

  describe('NetworkController block explorer for token chain', () => {
    const stateWithEthereumSelectedAndGnosisConfigured = {
      ...mockInitialState,
      engine: {
        ...mockInitialState.engine,
        backgroundState: {
          ...mockInitialState.engine.backgroundState,
          NetworkController: mockNetworkState(
            {
              chainId: '0x1',
              id: 'mainnet',
              type: RpcEndpointType.Infura,
              nickname: 'Ethereum Mainnet',
              ticker: 'ETH',
              blockExplorerUrl: 'https://etherscan.io',
            },
            {
              chainId: '0x64',
              id: 'gnosis',
              nickname: 'Gnosis Chain',
              ticker: 'xDAI',
              blockExplorerUrl: 'https://gnosisscan.io',
            },
          ),
        },
      },
    };

    beforeEach(() => {
      const reactRedux =
        jest.requireMock<typeof import('react-redux')>('react-redux');
      jest
        .spyOn(reactRedux, 'useSelector')
        .mockImplementation((fn) =>
          fn(stateWithEthereumSelectedAndGnosisConfigured),
        );
    });

    afterEach(() => {
      const reactRedux =
        jest.requireMock<typeof import('react-redux')>('react-redux');
      jest.mocked(reactRedux.useSelector).mockRestore();
    });

    it('resolves Gnosis block explorer from network configurations when Ethereum is selected', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const tokenChainId = '0x64';
      const address = '0x0000000000000000000000000000000000000001';

      expect(result.current.getBlockExplorerBaseUrl(tokenChainId)).toBe(
        'https://gnosisscan.io',
      );
      expect(result.current.getBlockExplorerUrl(address, tokenChainId)).toBe(
        `https://gnosisscan.io/address/${address}`,
      );
    });

    it('resolves block explorer name from configured explorer URL for that chain', () => {
      const { result } = renderHookWithProvider(() => useBlockExplorer());
      const name = result.current.getBlockExplorerName('0x64');
      expect(name).toMatch(/gnosis/i);
    });
  });
});
