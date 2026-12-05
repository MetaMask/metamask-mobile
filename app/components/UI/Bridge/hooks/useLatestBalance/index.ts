import { useEffect, useState, useCallback, useMemo } from 'react';
import { type Hex, type CaipChainId, isCaipChainId } from '@metamask/utils';
import { abiERC20 } from '@metamask/metamask-eth-abis';
import { Web3Provider } from '@ethersproject/providers';
import { formatUnits, getAddress, parseUnits } from 'ethers/lib/utils';
import { useSelector } from 'react-redux';
import { v4 as uuidv4 } from 'uuid';
import { selectSelectedInternalAccountByScope } from '../../../../../selectors/multichainAccounts/accounts';
import { getFormattedAddressFromInternalAccount } from '../../../../../core/Multichain/utils';
import { getProviderByChainId } from '../../../../../util/notifications/methods/common';
import { BigNumber, constants, Contract } from 'ethers';
import usePrevious from '../../../../hooks/usePrevious';
import {
  formatChainIdToCaip,
  isNativeAddress,
  isNonEvmChainId,
  SwapFeatureTag,
  type FeatureId,
} from '@metamask/bridge-controller';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../../util/trace';
import { useNonEvmTokensWithBalance } from '../useNonEvmTokensWithBalance';
import { isEthAddress } from '../../../../../util/address';
import useMoneyAccountBalance from '../../../Money/hooks/useMoneyAccountBalance';

export async function fetchAtomicTokenBalance(
  address: string,
  userAddress: string,
  web3Provider: Web3Provider,
): Promise<BigNumber> {
  const tokenContract = new Contract(address, abiERC20, web3Provider);
  const tokenBalancePromise = tokenContract
    ? tokenContract.balanceOf(userAddress)
    : Promise.resolve();
  return await tokenBalancePromise;
}

export const fetchEvmAtomicBalance = async (
  web3Provider: Web3Provider,
  selectedAddress: string,
  tokenAddress: string,
  chainId: Hex,
): Promise<BigNumber | undefined> => {
  if (tokenAddress && chainId) {
    if (tokenAddress === constants.AddressZero) {
      return await web3Provider.getBalance(getAddress(selectedAddress));
    }
    return await fetchAtomicTokenBalance(
      tokenAddress,
      selectedAddress,
      web3Provider,
    );
  }
  return undefined;
};

interface Balance {
  displayBalance: string;
  displayFiatBalance?: string;
  atomicBalance: BigNumber;
}

// Non-EVM chains are case sensitive
const normalizeTokenAddressForIdentity = (address?: string) =>
  address && isEthAddress(address) ? address.toLowerCase() : address;

// Used in case token and previous token are the same but chainId is in a different format
const normalizeChainIdForIdentity = (chainId?: Hex | CaipChainId) =>
  chainId ? formatChainIdToCaip(chainId) : undefined;

const getTokenIdentity = (token?: {
  address?: string;
  chainId?: Hex | CaipChainId;
}) =>
  `${normalizeTokenAddressForIdentity(token?.address) ?? ''}::${normalizeChainIdForIdentity(token?.chainId) ?? ''}`;

/**
 * A hook that fetches and returns the latest balance for a given token.
 * Latest balance is important because token balances can be cached and may not be updated immediately.
 * @param token.address - The token address.
 * @param token.isMoneyToken - Whether the token represents the money account. Live withdrawable mUSD is used instead of the cached BridgeToken balance
 * @param token.decimals - The token decimals.
 * @param token.chainId - The chain ID to be used for fetching the balance.
 * @param token.balance - The cached token balance as a non-atomic decimal string, e.g. "1.23456".
 * @param featureId - The feature requesting the latest balance. If this changes, balance will be re-fetched.
 * @returns An object containing the the balance as a non-atomic decimal string and the atomic balance as a BigNumber.
 */
export const useLatestBalance = (
  token: {
    address?: string;
    isMoneyToken?: boolean;
    decimals?: number;
    chainId?: Hex | CaipChainId;
    balance?: string;
    refreshKey?: string | number;
  },
  featureId?: FeatureId,
): Partial<Balance> | undefined => {
  const [balance, setBalance] = useState<Balance | undefined>(undefined);
  const chainId = token.chainId;
  const isMoneyToken = Boolean(token.isMoneyToken);
  const { withdrawableMusd, refetchBalance, withdrawableFiatFormatted } =
    useMoneyAccountBalance({
      enabled: isMoneyToken,
    });
  const getSelectedAccountByScope = useSelector(
    selectSelectedInternalAccountByScope,
  );
  const selectedAccount = chainId
    ? getSelectedAccountByScope(formatChainIdToCaip(chainId))
    : undefined;
  const selectedAddress = selectedAccount
    ? getFormattedAddressFromInternalAccount(selectedAccount)
    : undefined;
  const previousToken = usePrevious(token);
  const previousRefreshKey = usePrevious(token.refreshKey);

  // Returns native non-EVM asset and non-EVM tokens, contains balance and fiat values
  // Balance and fiat values are not truncated
  const nonEvmTokens = useNonEvmTokensWithBalance();

  const previousTokenIdentity = getTokenIdentity(previousToken);
  const tokenIdentity = getTokenIdentity(token);
  const tokenIdentityChanged = previousTokenIdentity !== tokenIdentity;

  const setBalanceIfChanged = useCallback((nextBalance: Balance) => {
    setBalance((currentBalance) => {
      if (!currentBalance) {
        return nextBalance;
      }

      if (
        currentBalance.displayBalance === nextBalance.displayBalance &&
        currentBalance.atomicBalance.eq(nextBalance.atomicBalance)
      ) {
        return currentBalance;
      }

      return nextBalance;
    });
  }, []);

  const handleFetchEvmAtomicBalance = useCallback(async () => {
    if (
      token.address &&
      token.decimals !== undefined &&
      chainId &&
      !isCaipChainId(chainId) &&
      selectedAddress &&
      isEthAddress(selectedAddress)
    ) {
      const traceId = uuidv4();
      let traceResult: 'success' | 'error' = 'success';

      try {
        trace({
          name: TraceName.BridgeBalancesUpdated,
          op: TraceOperation.BridgeDataFetch,
          id: traceId,
          data: {
            srcChainId: chainId,
            isNative: isNativeAddress(token?.address),
          },
          tags: { feature: SwapFeatureTag.SWAP },
          startTime: Date.now(),
        });
        const web3Provider = getProviderByChainId(chainId);
        const atomicBalance = await fetchEvmAtomicBalance(
          web3Provider,
          selectedAddress,
          token.address,
          chainId,
        );
        if (atomicBalance && token.decimals !== undefined) {
          setBalanceIfChanged({
            displayBalance: formatUnits(atomicBalance, token.decimals),
            atomicBalance,
          });
        }
      } catch (error) {
        traceResult = 'error';
        console.error('Error fetching EVM token balance:', error);
      } finally {
        endTrace({
          name: TraceName.BridgeBalancesUpdated,
          id: traceId,
          timestamp: Date.now(),
          data: { result: traceResult },
        });
      }
    }
  }, [
    token.address,
    token.decimals,
    chainId,
    selectedAddress,
    setBalanceIfChanged,
  ]);

  // No need to fetch the balance for non-EVM tokens, use the balance provided by the
  // multichain balances controller
  const handleNonEvmAtomicBalance = useCallback(async () => {
    if (
      token.address &&
      token.decimals !== undefined &&
      chainId &&
      isNonEvmChainId(chainId) &&
      selectedAddress
    ) {
      const displayBalance = nonEvmTokens.find(
        (nonEvmToken) =>
          nonEvmToken.address === token.address &&
          nonEvmToken.chainId === chainId,
      )?.balance;

      if (displayBalance && token.decimals !== undefined) {
        setBalanceIfChanged({
          displayBalance,
          atomicBalance: parseUnits(displayBalance, token.decimals),
        });
      } else {
        setBalanceIfChanged({
          displayBalance: '0',
          atomicBalance: parseUnits('0'),
        });
      }
    }
  }, [
    token.address,
    token.decimals,
    chainId,
    selectedAddress,
    nonEvmTokens,
    setBalanceIfChanged,
  ]);

  useEffect(() => {
    // Reset balance state when token identity changes to prevent stale balance display.
    if (tokenIdentityChanged) {
      setBalance(undefined);
    }
  }, [previousTokenIdentity, tokenIdentity, tokenIdentityChanged]);

  useEffect(() => {
    // Money tokens are vault balances, not the selected EOA's on-chain token.
    if (isMoneyToken) {
      return;
    }
    // In case chainId is undefined, exit early to avoid
    // calling handleFetchEvmAtomicBalance which will trigger an invalid address error
    // when selectedAddress is a non-EVM chain.
    if (!chainId || isCaipChainId(chainId)) {
      return;
    }

    handleFetchEvmAtomicBalance();
  }, [
    chainId,
    handleFetchEvmAtomicBalance,
    token.refreshKey,
    featureId,
    isMoneyToken,
  ]);

  useEffect(() => {
    if (isMoneyToken) {
      return;
    }
    if (!chainId || !isCaipChainId(chainId) || !isNonEvmChainId(chainId)) {
      return;
    }

    handleNonEvmAtomicBalance();
  }, [
    chainId,
    handleNonEvmAtomicBalance,
    token.refreshKey,
    featureId,
    isMoneyToken,
  ]);

  useEffect(() => {
    if (!isMoneyToken) {
      return;
    }
    if (
      previousRefreshKey === undefined ||
      previousRefreshKey === token.refreshKey
    ) {
      return;
    }

    refetchBalance();
  }, [isMoneyToken, previousRefreshKey, token.refreshKey, refetchBalance]);

  const cachedBalance = useMemo(() => {
    const displayBalance = token.balance;

    let atomicBalance: BigNumber | undefined;
    if (token.balance) {
      try {
        atomicBalance = parseUnits(token.balance, token.decimals);
      } catch {
        atomicBalance = undefined;
      }
    }

    return { displayBalance, atomicBalance };
  }, [token.balance, token.decimals]);

  const latestBalance = useMemo(() => {
    if (isMoneyToken) {
      const displayBalance =
        withdrawableMusd?.toFixed() ?? token.balance ?? '0';
      let atomicBalance = BigNumber.from(0);
      if (token.decimals !== undefined) {
        try {
          atomicBalance = parseUnits(displayBalance, token.decimals);
        } catch {
          atomicBalance = BigNumber.from(0);
        }
      }
      const displayFiatBalance = isMoneyToken
        ? withdrawableFiatFormatted
        : undefined;
      return {
        displayBalance,
        displayFiatBalance,
        atomicBalance,
      };
    }
    if (!token.address || token.decimals === undefined) {
      return undefined;
    }

    // If the token identity has changed, return cached balance of new token
    // so we have time to fetch the new balance.
    if (tokenIdentityChanged) {
      return cachedBalance;
    }

    // Return balance if it exists, otherwise return cached balance of new token
    return balance ?? cachedBalance;
  }, [
    balance,
    cachedBalance,
    isMoneyToken,
    withdrawableFiatFormatted,
    token.address,
    token.balance,
    token.decimals,
    tokenIdentityChanged,
    withdrawableMusd,
  ]);

  return latestBalance;
};
