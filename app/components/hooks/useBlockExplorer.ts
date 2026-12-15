import { createWebviewNavDetails } from '../../util/navigation/webviewNavigation';
import { useCallback } from 'react';
import { RPC } from '../../constants/network';
import {
  findBlockExplorerForRpc,
  findBlockExplorerUrlForChain,
  getBlockExplorerName as getBlockExplorerNameFromUrl,
  getHexEvmChainId,
} from '../../util/networks';
import {
  getEtherscanAddressUrl,
  getEtherscanBaseUrl,
} from '../../util/etherscan';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../core/NavigationService/types';
import { strings } from '../../../locales/i18n';
import {
  selectNetworkConfigurations,
  selectProviderConfig,
} from '../../selectors/networkController';
import Routes from '../../constants/navigation/Routes';
import {
  MAINNET_BLOCK_EXPLORER,
  LINEA_MAINNET_BLOCK_EXPLORER,
  LINEA_SEPOLIA_BLOCK_EXPLORER,
  SEPOLIA_BLOCK_EXPLORER,
  BASE_MAINNET_BLOCK_EXPLORER,
} from '../../constants/urls';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import {
  formatBlockExplorerAddressUrl,
  formatBlockExplorerTokenUrl,
} from '../../core/Multichain/networks';
import { MULTICHAIN_NETWORK_BLOCK_EXPLORER_FORMAT_URLS_MAP } from '../../core/Multichain/constants';
import { isNonEvmChainId } from '../../core/Multichain/utils';
import { PopularList } from '../../util/networks/customNetworks';

const useBlockExplorer = (chainId?: string) => {
  const navigation = useNavigation<AppNavigationProp>();
  const providerConfig = useSelector(selectProviderConfig);
  const networkConfigurations = useSelector(selectNetworkConfigurations);

  const toHexChainIdForEvmLookup = useCallback(
    (inputChainId: string) => getHexEvmChainId(inputChainId) ?? inputChainId,
    [],
  );

  // Helper function to get base block explorer URL for EVM chains
  const getEvmBlockExplorerUrl = useCallback((targetChainId: string) => {
    // First check the hardcoded constants for built-in networks
    const builtInBlockExplorers = {
      [CHAIN_IDS.MAINNET]: MAINNET_BLOCK_EXPLORER,
      [CHAIN_IDS.LINEA_MAINNET]: LINEA_MAINNET_BLOCK_EXPLORER,
      [CHAIN_IDS.LINEA_SEPOLIA]: LINEA_SEPOLIA_BLOCK_EXPLORER,
      [CHAIN_IDS.SEPOLIA]: SEPOLIA_BLOCK_EXPLORER,
      [CHAIN_IDS.BASE]: BASE_MAINNET_BLOCK_EXPLORER,
    };

    if (
      builtInBlockExplorers[targetChainId as keyof typeof builtInBlockExplorers]
    ) {
      return builtInBlockExplorers[
        targetChainId as keyof typeof builtInBlockExplorers
      ];
    }

    // Then check the comprehensive PopularList for additional networks
    const popularNetwork = PopularList.find(
      (network) => network.chainId === targetChainId,
    );
    if (popularNetwork?.rpcPrefs?.blockExplorerUrl) {
      return popularNetwork.rpcPrefs.blockExplorerUrl;
    }

    return null;
  }, []);

  const getBlockExplorerUrl = useCallback(
    (address: string, targetChainId?: string) => {
      const currentChainId = targetChainId || chainId;

      // Handle non-EVM chains
      if (currentChainId && isNonEvmChainId(currentChainId)) {
        const blockExplorerUrls =
          MULTICHAIN_NETWORK_BLOCK_EXPLORER_FORMAT_URLS_MAP[
            currentChainId as keyof typeof MULTICHAIN_NETWORK_BLOCK_EXPLORER_FORMAT_URLS_MAP
          ];
        return blockExplorerUrls
          ? formatBlockExplorerAddressUrl(blockExplorerUrls, address)
          : null;
      }

      // For specific EVM chain block explorers
      if (currentChainId) {
        const hexChainId = toHexChainIdForEvmLookup(currentChainId);
        const baseUrl = getEvmBlockExplorerUrl(hexChainId);
        if (baseUrl) {
          return `${baseUrl}/address/${address}`;
        }
        const explorerFromNetworkConfig = findBlockExplorerUrlForChain(
          currentChainId,
          networkConfigurations,
        );
        if (explorerFromNetworkConfig) {
          return `${explorerFromNetworkConfig}/address/${address}`;
        }
      }

      // For RPC networks, try to find custom block explorer
      const { type, rpcUrl } = providerConfig;
      if (type === RPC && rpcUrl) {
        const blockExplorer = findBlockExplorerForRpc(
          rpcUrl,
          networkConfigurations,
        );
        return blockExplorer ? `${blockExplorer}/address/${address}` : null;
      }

      // Fallback to etherscan-based URL
      return getEtherscanAddressUrl(type, address);
    },
    [
      chainId,
      providerConfig,
      networkConfigurations,
      getEvmBlockExplorerUrl,
      toHexChainIdForEvmLookup,
    ],
  );

  /**
   * Returns the block explorer URL for a token's detail page.
   * Uses a dedicated token page URL when the explorer supports it,
   * otherwise falls back to the standard address URL.
   */
  const getBlockExplorerTokenUrl = useCallback(
    (address: string, targetChainId?: string) => {
      const currentChainId = targetChainId || chainId;

      if (currentChainId && isNonEvmChainId(currentChainId)) {
        const blockExplorerUrls =
          MULTICHAIN_NETWORK_BLOCK_EXPLORER_FORMAT_URLS_MAP[
            currentChainId as keyof typeof MULTICHAIN_NETWORK_BLOCK_EXPLORER_FORMAT_URLS_MAP
          ];
        return blockExplorerUrls
          ? formatBlockExplorerTokenUrl(blockExplorerUrls, address)
          : null;
      }

      return getBlockExplorerUrl(address, targetChainId);
    },
    [chainId, getBlockExplorerUrl],
  );

  /**
   * Returns the base block explorer URL for a given chain (without any address path).
   * Useful for navigating to the block explorer homepage for native currencies.
   */
  const getBlockExplorerBaseUrl = useCallback(
    (targetChainId?: string) => {
      const currentChainId = targetChainId || chainId;

      // Handle non-EVM chains
      if (currentChainId && isNonEvmChainId(currentChainId)) {
        const blockExplorerUrls =
          MULTICHAIN_NETWORK_BLOCK_EXPLORER_FORMAT_URLS_MAP[
            currentChainId as keyof typeof MULTICHAIN_NETWORK_BLOCK_EXPLORER_FORMAT_URLS_MAP
          ];
        return blockExplorerUrls ? blockExplorerUrls.url : null;
      }

      // For specific EVM chain block explorers
      if (currentChainId) {
        const hexChainId = toHexChainIdForEvmLookup(currentChainId);
        const baseUrl = getEvmBlockExplorerUrl(hexChainId);
        if (baseUrl) {
          return baseUrl;
        }
        const explorerFromNetworkConfig = findBlockExplorerUrlForChain(
          currentChainId,
          networkConfigurations,
        );
        if (explorerFromNetworkConfig) {
          return explorerFromNetworkConfig;
        }
      }

      // For RPC networks, try to find custom block explorer
      const { type, rpcUrl } = providerConfig;
      if (type === RPC && rpcUrl) {
        const blockExplorer = findBlockExplorerForRpc(
          rpcUrl,
          networkConfigurations,
        );
        return blockExplorer || null;
      }

      // Fallback to etherscan-based URL
      return getEtherscanBaseUrl(type);
    },
    [
      chainId,
      providerConfig,
      networkConfigurations,
      getEvmBlockExplorerUrl,
      toHexChainIdForEvmLookup,
    ],
  );

  const toBlockExplorer = useCallback(
    (address: string, targetChainId?: string) => {
      const accountLink = getBlockExplorerUrl(address, targetChainId);

      if (!accountLink) {
        return;
      }

      navigation.navigate(
        ...createWebviewNavDetails({
          url: accountLink,
        }),
      );
    },
    [navigation, getBlockExplorerUrl],
  );

  const getBlockExplorerName = useCallback(
    (targetChainId?: string) => {
      const currentChainId = targetChainId || chainId;

      // Handle non-EVM chains
      if (currentChainId && isNonEvmChainId(currentChainId)) {
        const blockExplorerUrls =
          MULTICHAIN_NETWORK_BLOCK_EXPLORER_FORMAT_URLS_MAP[
            currentChainId as keyof typeof MULTICHAIN_NETWORK_BLOCK_EXPLORER_FORMAT_URLS_MAP
          ];
        return blockExplorerUrls
          ? getBlockExplorerNameFromUrl(blockExplorerUrls.url)
          : strings('swaps.block_explorer');
      }

      // For specific EVM chain block explorers
      if (currentChainId) {
        const hexChainId = toHexChainIdForEvmLookup(currentChainId);
        const baseUrl = getEvmBlockExplorerUrl(hexChainId);
        if (baseUrl) {
          return getBlockExplorerNameFromUrl(baseUrl);
        }
        const explorerFromNetworkConfig = findBlockExplorerUrlForChain(
          currentChainId,
          networkConfigurations,
        );
        if (explorerFromNetworkConfig) {
          return getBlockExplorerNameFromUrl(explorerFromNetworkConfig);
        }
      }

      // For RPC networks, try to find custom block explorer
      const { type, rpcUrl } = providerConfig;
      if (type === RPC && rpcUrl) {
        const blockExplorer = findBlockExplorerForRpc(
          rpcUrl,
          networkConfigurations,
        );
        return blockExplorer
          ? getBlockExplorerNameFromUrl(blockExplorer)
          : strings('swaps.block_explorer');
      }

      // Fallback to etherscan-based URL
      return getBlockExplorerNameFromUrl(getEtherscanAddressUrl(type, ''));
    },
    [
      chainId,
      providerConfig,
      networkConfigurations,
      getEvmBlockExplorerUrl,
      toHexChainIdForEvmLookup,
    ],
  );

  return {
    toBlockExplorer,
    getBlockExplorerUrl,
    getBlockExplorerTokenUrl,
    getBlockExplorerName,
    getEvmBlockExplorerUrl,
    getBlockExplorerBaseUrl,
  };
};

export default useBlockExplorer;
