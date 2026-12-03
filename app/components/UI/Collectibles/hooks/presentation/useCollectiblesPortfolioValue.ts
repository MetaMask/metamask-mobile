import { useCollectiblesWalletCardsBalance } from '../collectibles-api/useCollectiblesWalletCardsBalance';
import { useSelector } from 'react-redux';
import { selectCollectiblesEnabled } from '../../selectors/featureFlags';
import { usePackPartnerAccount } from '../../providers/pack-partner/hooks/usePackPartnerAccount';

export type CollectiblesPortfolioValue =
  | { status: 'ready'; valueUsd: number }
  | { status: 'loading' | 'error' | 'unavailable' };

/** USD input for the homepage and collection total. The API returns six-decimal base units. */
export const useCollectiblesPortfolioValue = (): CollectiblesPortfolioValue => {
  const enabled = useSelector(selectCollectiblesEnabled);
  const account = usePackPartnerAccount();
  const query = useCollectiblesWalletCardsBalance(account?.address ?? '', {
    enabled: enabled && Boolean(account),
  });
  if (!enabled || !account) return { status: 'unavailable' };
  if (query.data === undefined)
    return { status: query.isError ? 'error' : 'loading' };
  if (query.data.totalInsuredValue === null) return { status: 'unavailable' };
  const valueUsd = Number(query.data.totalInsuredValue) / 1_000_000;
  return Number.isFinite(valueUsd)
    ? { status: 'ready', valueUsd }
    : { status: 'error' };
};
