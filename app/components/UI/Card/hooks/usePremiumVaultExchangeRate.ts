import { useSelector } from 'react-redux';
import { useQuery } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';
import { selectMoneyAccountPremiumVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { getProviderByChainId } from '../../../../util/notifications/methods/common';
import { MUSD_DECIMALS } from '../../Earn/constants/musd';
import { getVaultRate } from '../../Money/utils/moneyAccountTransactions';

const PREMIUM_RATE_STALE_TIME_MS = 5 * 60 * 1000;

/**
 * mUSD value of one pvmUSD share. Undefined while loading or when the rate
 * cannot be read, so callers can fall back to 1:1.
 */
export const usePremiumVaultExchangeRate = ({
  enabled,
}: {
  enabled: boolean;
}): { rate: number | undefined; isPending: boolean } => {
  const vault = useSelector(selectMoneyAccountPremiumVaultConfig);
  const accountantAddress = vault?.accountantAddress;
  const chainId = vault?.chainId;

  const { data, isFetching } = useQuery({
    queryKey: ['card', 'premium-vault-rate', chainId, accountantAddress],
    enabled: enabled && Boolean(accountantAddress && chainId),
    staleTime: PREMIUM_RATE_STALE_TIME_MS,
    queryFn: async (): Promise<number | null> => {
      const provider = chainId ? getProviderByChainId(chainId) : undefined;
      if (!provider || !accountantAddress) {
        return null;
      }
      const raw = await getVaultRate({ accountantAddress, provider });
      const rate = new BigNumber(raw.toString()).shiftedBy(-MUSD_DECIMALS);
      return rate.isGreaterThan(0) ? rate.toNumber() : null;
    },
  });

  return {
    rate: data ?? undefined,
    isPending: data === undefined && isFetching,
  };
};
