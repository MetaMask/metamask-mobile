import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { usePackPartnerAccount } from '../../../../../UI/Collectibles/providers/pack-partner/hooks/usePackPartnerAccount';
import { useCollectiblesWalletCardsBalance } from '../../../../../UI/Collectibles/hooks/collectibles-api/useCollectiblesWalletCardsBalance';
import { selectCollectiblesEnabled } from '../../../../../UI/Collectibles/selectors/featureFlags';
import { usdFromBaseUnits } from '../../../../../UI/Collectibles/providers/pack-partner/utils/format';
import { useIsScreenFocused } from '../../../../../../hooks/useIsScreenFocused';
import type { BalanceSlice, FiatConverter } from '../../types';

function getSliceValue(
  isEnabled: boolean,
  hasAccount: boolean,
  {
    data,
    isError,
    isPending,
  }: ReturnType<typeof useCollectiblesWalletCardsBalance>,
  toUserCurrency: FiatConverter,
) {
  if (!isEnabled) {
    return { status: 'ineligible' as const, valueFiat: 0 };
  }

  if (!hasAccount) {
    return { status: 'ready' as const, valueFiat: 0 };
  }

  if (isError && data === undefined) {
    return { status: 'error' as const, valueFiat: 0 };
  }

  if (isPending) {
    return { status: 'loading' as const, valueFiat: 0 };
  }

  const insuredBaseUnits = data?.totalInsuredValue;

  if (insuredBaseUnits == null) {
    return { status: 'error' as const, valueFiat: 0 };
  }

  const converted = toUserCurrency(usdFromBaseUnits(insuredBaseUnits));

  if (converted === undefined || !Number.isFinite(converted)) {
    return { status: 'error' as const, valueFiat: 0 };
  }

  return { status: 'ready' as const, valueFiat: converted };
}

export function useCollectiblesSlice(
  toUserCurrency: FiatConverter,
): BalanceSlice {
  const isEnabled = useSelector(selectCollectiblesEnabled);
  const account = usePackPartnerAccount();
  const isFocused = useIsScreenFocused();

  const address = account?.address ?? '';
  const hasAccount = Boolean(address);

  const query = useCollectiblesWalletCardsBalance(address, {
    enabled: isEnabled && hasAccount,
    subscribed: isFocused,
  });

  const { status, valueFiat } = getSliceValue(
    isEnabled,
    hasAccount,
    query,
    toUserCurrency,
  );

  return useMemo(
    () => ({
      key: 'collectibles' as const,
      isVisible: isEnabled,
      valueFiat,
      status,
    }),
    [isEnabled, status, valueFiat],
  );
}
