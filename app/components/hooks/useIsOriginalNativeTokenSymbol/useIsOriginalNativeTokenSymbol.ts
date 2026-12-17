import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { CURRENCY_SYMBOL_BY_CHAIN_ID } from '../../../constants/network';
import { selectUseSafeChainsListValidation } from '../../../selectors/preferencesController';
import { selectEvmNetworkConfigurationsByChainId } from '../../../selectors/networkController';
import { useSafeChains, type SafeChain } from '../useSafeChains';
import { isNonEvmChainId } from '../../../core/Multichain/utils';
import type { Hex } from '@metamask/byte-utils';

const hasLoadedSafeChains = (
  safeChainsList: SafeChain[] | undefined,
): safeChainsList is SafeChain[] =>
  Boolean(safeChainsList && safeChainsList.length > 0);

const readMatchedNativeSymbol = (
  matchedChain: SafeChain | undefined,
): string | null => matchedChain?.nativeCurrency?.symbol ?? null;

const symbolsMatchIgnoringCase = (
  symbol: string | null | undefined,
  ticker: string | null | undefined,
): boolean => symbol?.toLowerCase() === ticker?.toLowerCase();

const isNonEvmOrUnconfiguredChain = (
  chainId: string,
  evmNetworkConfigurationsByChainId: ReturnType<
    typeof selectEvmNetworkConfigurationsByChainId
  >,
): boolean =>
  isNonEvmChainId(chainId) ||
  evmNetworkConfigurationsByChainId?.[chainId as Hex] === undefined;

/**
 * Hook that check if the used symbol match with the original symbol of given network
 * @returns Boolean indicating if the native symbol is correct
 */

function useIsOriginalNativeTokenSymbol(
  chainId: string,
  ticker: string | undefined,
  type: string,
): boolean | null {
  const { safeChains: safeChainsList, error: safeChainsError } =
    useSafeChains();
  const [isOriginalNativeSymbol, setIsOriginalNativeSymbol] = useState<
    boolean | null
  >(null);

  const useSafeChainsListValidation = useSelector(
    selectUseSafeChainsListValidation,
  );
  const evmNetworkConfigurationsByChainId = useSelector(
    selectEvmNetworkConfigurationsByChainId,
  );

  useEffect(() => {
    async function getNativeTokenSymbol(networkId: string) {
      try {
        // Non-EVM or not in networkConfigurationsByChainId: treat as original (no scam warning)
        if (
          isNonEvmOrUnconfiguredChain(
            chainId,
            evmNetworkConfigurationsByChainId,
          )
        ) {
          setIsOriginalNativeSymbol(true);
          return;
        }

        // Skip if the network doesn't have symbol
        if (!ticker) {
          setIsOriginalNativeSymbol(true);
          return;
        }

        // Skip network safety checks and warning tooltip if privacy toggle is off.
        if (!useSafeChainsListValidation) {
          setIsOriginalNativeSymbol(true);
          return;
        }

        // check first on the CURRENCY_SYMBOL_BY_CHAIN_ID
        const mappedCurrencySymbol = CURRENCY_SYMBOL_BY_CHAIN_ID[networkId];

        if (mappedCurrencySymbol) {
          setIsOriginalNativeSymbol(
            symbolsMatchIgnoringCase(mappedCurrencySymbol, ticker),
          );
          return;
        }

        // If chains API failed, can't verify - assume unsafe
        if (safeChainsError) {
          setIsOriginalNativeSymbol(false);
          return;
        }

        // Wait for safeChainsList to load before checking
        // Keep state as null (loading) to avoid false warnings
        if (!hasLoadedSafeChains(safeChainsList)) {
          return;
        }

        // check safety network using a third part
        const matchedChain = safeChainsList.find(
          (network) => network.chainId === parseInt(networkId),
        );

        const symbol = readMatchedNativeSymbol(matchedChain);
        setIsOriginalNativeSymbol(symbolsMatchIgnoringCase(symbol, ticker));
        return;
      } catch (err) {
        setIsOriginalNativeSymbol(false);
      }
    }
    getNativeTokenSymbol(chainId);
  }, [
    chainId,
    ticker,
    type,
    useSafeChainsListValidation,
    safeChainsList,
    safeChainsError,
    evmNetworkConfigurationsByChainId,
  ]);

  return isOriginalNativeSymbol;
}

export default useIsOriginalNativeTokenSymbol;
