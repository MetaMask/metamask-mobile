import { useState, useEffect, Dispatch, SetStateAction } from 'react';
import Engine from '../../core/Engine';
import type BN4 from 'bnjs4';

/**
 * Hook to handle the balance of ERC20 tokens
 * @property requestedTokenAddress Token contract address
 * @property userCurrentAddress Public address which holds the token
 * @returns Array that consists of `[balance, loading, error]`
 */

const useTokenBalance = (
  requestedTokenAddress: string,
  userCurrentAddress: string,
  networkClientId?: string,
): [BN4 | null, boolean, boolean] => {
  // This hook should be only used with ERC20 tokens
  const [tokenBalance, setTokenBalance]: [
    BN4 | null,
    Dispatch<SetStateAction<BN4 | null>>,
  ] = useState<BN4 | null>(null);
  const [loading, setLoading]: [boolean, Dispatch<SetStateAction<boolean>>] =
    useState<boolean>(true);
  const [error, setError]: [boolean, Dispatch<SetStateAction<boolean>>] =
    useState<boolean>(false);
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { AssetsContractController }: any = Engine.context;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    AssetsContractController.getERC20BalanceOf(
      requestedTokenAddress,
      userCurrentAddress,
      networkClientId,
    )
      .then((balance: BN4) => {
        if (!cancelled) {
          setTokenBalance(balance);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    AssetsContractController,
    requestedTokenAddress,
    userCurrentAddress,
    networkClientId,
  ]);

  return [tokenBalance, loading, error];
};

export default useTokenBalance;
