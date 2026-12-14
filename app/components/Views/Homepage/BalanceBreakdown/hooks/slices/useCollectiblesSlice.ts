import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { usePackPartnerAccount } from '../../../../../UI/Collectibles/providers/pack-partner/hooks/usePackPartnerAccount';
import { useCollectiblesWalletCardsBalance } from '../../../../../UI/Collectibles/hooks/collectibles-api/useCollectiblesWalletCardsBalance';
import { selectCollectiblesEnabled } from '../../../../../UI/Collectibles/selectors/featureFlags';
import { usdFromBaseUnits } from '../../../../../UI/Collectibles/providers/pack-partner/utils/format';
import { useIsScreenFocused } from '../../../../../../hooks/useIsScreenFocused';
import type { BalanceSlice, FiatConverter, SliceStatus } from '../../types';
import { syncCollectiblesPortfolioDailySamples } from '../../utils/collectiblesPortfolioDailyBaseline';

interface DailyBaseline {
  address: string;
  fiat: number;
}

export function useCollectiblesSlice(
  toUserCurrency: FiatConverter,
): BalanceSlice {
  const isEnabled = useSelector(selectCollectiblesEnabled);
  const account = usePackPartnerAccount();
  const address = account?.address ?? '';
  const hasAccount = Boolean(address);
  const isFocused = useIsScreenFocused();
  const [dailyBaseline, setDailyBaseline] = useState<DailyBaseline>();

  const { data, isError, isPending, refetch } =
    useCollectiblesWalletCardsBalance(address, {
      enabled: isEnabled && hasAccount,
    });

  useEffect(() => {
    if (!isFocused || !hasAccount || !isEnabled) {
      return;
    }
    refetch().catch(() => undefined);
  }, [hasAccount, isEnabled, isFocused, refetch]);

  const { status, valueFiat, valueUsd } = useMemo((): {
    status: SliceStatus;
    valueFiat: number;
    valueUsd?: number;
  } => {
    if (!isEnabled) {
      return { status: 'ineligible', valueFiat: 0 };
    }
    if (!hasAccount) {
      return { status: 'ready', valueFiat: 0, valueUsd: 0 };
    }
    if (isError && data === undefined) {
      return { status: 'error', valueFiat: 0 };
    }
    if (isPending && data === undefined) {
      return { status: 'loading', valueFiat: 0 };
    }
    const insuredBaseUnits = data?.totalInsuredValue;
    const usd =
      insuredBaseUnits == null ? 0 : usdFromBaseUnits(insuredBaseUnits);
    const converted = toUserCurrency(usd);
    if (converted === undefined || !Number.isFinite(converted)) {
      return { status: 'error', valueFiat: 0 };
    }
    return { status: 'ready', valueFiat: converted, valueUsd: usd };
  }, [data, hasAccount, isEnabled, isError, isPending, toUserCurrency]);

  useEffect(() => {
    if (status !== 'ready' || !hasAccount || valueUsd === undefined) {
      setDailyBaseline(undefined);
      return;
    }
    let cancelled = false;
    syncCollectiblesPortfolioDailySamples(address, valueUsd)
      .then(({ baselineUsd }) => {
        if (cancelled) {
          return;
        }
        const baselineFiat =
          baselineUsd !== undefined ? toUserCurrency(baselineUsd) : undefined;
        setDailyBaseline(
          baselineFiat !== undefined && Number.isFinite(baselineFiat)
            ? { address, fiat: baselineFiat }
            : undefined,
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [address, hasAccount, status, toUserCurrency, valueUsd]);

  const dailyBaselineFiat =
    dailyBaseline?.address === address ? dailyBaseline.fiat : undefined;

  const delta = useMemo(() => {
    if (
      status !== 'ready' ||
      dailyBaselineFiat === undefined ||
      !Number.isFinite(dailyBaselineFiat)
    ) {
      return undefined;
    }
    return { amount: valueFiat - dailyBaselineFiat };
  }, [dailyBaselineFiat, status, valueFiat]);

  return useMemo(
    () => ({
      key: 'collectibles' as const,
      isVisible: isEnabled,
      valueFiat,
      delta,
      status,
    }),
    [delta, isEnabled, status, valueFiat],
  );
}
