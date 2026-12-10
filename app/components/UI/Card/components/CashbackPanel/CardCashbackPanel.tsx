import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { strings } from '../../../../../../locales/i18n';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  CardProviderIds,
  CardRedeemWithdrawalInProgressError,
} from '../../../../../core/Engine/controllers/card-controller/provider-types';
import {
  ToastContext,
  ToastVariants,
} from '../../../../../component-library/components/Toast';
import { IconName as ToastIconName } from '../../../../../component-library/components/Icons/Icon';
import Routes from '../../../../../constants/navigation/Routes';
import {
  selectCardActiveProviderId,
  selectCardHomeDataStatus,
} from '../../../../../selectors/cardController';
import { getMemoizedInternalAccountByAddress } from '../../../../../selectors/accountsController';
import type { RootState } from '../../../../../reducers';
import { useTheme } from '../../../../../util/theme';
import { formatWithThreshold } from '../../../../../util/assets';
import { formatAddress } from '../../../../../util/address';
import {
  ImpactMoment,
  fireImpact,
  playSuccessNotification,
} from '../../../../../util/haptics';
import useRedeemableWallet, {
  type RedeemableWalletState,
} from '../../hooks/useRedeemableWallet';
import useRedeemDestination from '../../hooks/useRedeemDestination';
import { useMoneyAccountCardLinkage } from '../../hooks/useMoneyAccountCardLinkage';
import { CASHBACK_MONEY_ACCOUNT_ORIGIN } from '../../hooks/useCardPostAuthRedirect';
import { getRedeemWithdrawalAmounts } from '../../Views/RedeemWallet/RedeemWallet.utils';
import useImmersveCashbackWallet from '../../Views/Cashback/useImmersveCashbackWallet';
import CashbackPanel, { type CashbackPanelStatus } from './CashbackPanel';
import { formatClaimAmount, getCashbackBalance } from './CashbackPanel.utils';
import { formatCashbackRate } from '../../util/cashbackRate';

// Cashback is always USD-denominated (mUSD), so show plain "$10.00" in every
// locale rather than "US$10.00".
const formatUsd = (value: number): string =>
  formatWithThreshold(value, 0.01, 'en-US', {
    style: 'currency',
    currency: 'USD',
  });

export interface CardCashbackPanelProps {
  /**
   * Plays the full-screen coin rain (owned by the screen so it can cover the
   * whole view). Call `onDone` when it has finished.
   */
  onCelebrate?: (onDone: () => void) => void;
  /**
   * The card cashback rate in basis points (100 is 1%, 300 is 3%), shown in
   * the panel title. Card home passes `getCardCashbackRateBps`. Leave it unset
   * when the rate is unknown: the title then reads "Cashback".
   */
  cashbackRateBps?: number | null;
  /**
   * Claim tapped while the balance can't be claimed right now (backend not
   * withdrawable, or no resolvable destination). The screen shows the
   * "Can't claim right now" sheet so it covers the whole view. The reason,
   * when the source has one, replaces the sheet's default sentence.
   */
  onUnclaimable?: (reason?: string) => void;
}

interface CardCashbackPanelViewProps extends CardCashbackPanelProps {
  source: RedeemableWalletState;
}

/**
 * Card home cashback panel (mUSD back). Pays out the full balance with one
 * tap and celebrates in place. Baanx reads its reward wallet; Immersve reads
 * Rewards Money's card summary. Replaces the old mUSD Back row and screen.
 */
const CardCashbackPanelView = ({
  source,
  onCelebrate,
  cashbackRateBps,
  onUnclaimable,
}: CardCashbackPanelViewProps) => {
  const navigation = useNavigation<AppNavigationProp>();
  const theme = useTheme();
  const { toastRef } = useContext(ToastContext);
  const cardHomeDataStatus = useSelector(selectCardHomeDataStatus);
  const { startLinkFlow, canLink: canLinkMoneyAccount } =
    useMoneyAccountCardLinkage();

  const {
    wallet,
    isLoading,
    error,
    estimation,
    isEstimating,
    fetchEstimation,
    withdraw,
    isWithdrawing,
    withdrawError,
    monitoringStatus,
    monitoringError,
    resetWithdraw,
    destination: sourceDestination,
    labels,
  } = source;

  // A source that already knows where the payout lands (Immersve: the Money
  // vault) skips the Baanx destination lookup. The hook still runs so the
  // call stays unconditional.
  const resolvedDestination = useRedeemDestination({
    currency: wallet?.currency,
    network: estimation?.network,
  });
  const destination = sourceDestination ?? resolvedDestination;
  const receivingAddress = destination.isMoneyAccountDestination
    ? undefined
    : destination.receivingAddress;
  const receivingAccount = useSelector((state: RootState) =>
    receivingAddress
      ? getMemoizedInternalAccountByAddress(state, receivingAddress)
      : undefined,
  );
  const receivingAccountName = receivingAccount?.metadata?.name;
  let destinationName: string | undefined;
  if (receivingAccountName) {
    destinationName = receivingAccountName;
  } else if (receivingAddress) {
    // An unnamed account (missing or empty name) falls back to the address.
    destinationName = formatAddress(receivingAddress, 'short');
  }

  // A claim always pays out the full balance (no minimum, no $5 steps).
  const balance = useMemo(
    () => getCashbackBalance(wallet?.balance),
    [wallet?.balance],
  );
  const fee = getRedeemWithdrawalAmounts(
    String(balance),
    estimation?.price ?? '0',
  );

  // The destination comes from the estimation, so load it with the wallet.
  useEffect(() => {
    if (wallet) {
      fetchEstimation().catch(() => undefined);
    }
  }, [wallet, fetchEstimation]);

  const needsSetup =
    cardHomeDataStatus === 'success' &&
    destination.isResolved &&
    !destination.hasApprovedDestination;
  const showSetup =
    needsSetup &&
    (!destination.isMoneyAccountDestination || canLinkMoneyAccount);

  let status: CashbackPanelStatus;
  // A claim in flight wins over refetches, so the panel never drops to a
  // skeleton mid-claim.
  if (isWithdrawing || monitoringStatus === 'monitoring') {
    status = 'claiming';
  } else if (isLoading || (!estimation && isEstimating && balance > 0)) {
    status = 'loading';
  } else if (error) {
    status = 'unavailable';
  } else if (showSetup) {
    status = destination.isMoneyAccountDestination
      ? 'setupMoneyAccount'
      : 'setupFunding';
  } else if (balance > 0 && fee.hasInsufficientBalance) {
    // Too small to cover the payout fee.
    status = 'belowMinimum';
  } else if (
    balance > 0 &&
    (!(wallet?.isWithdrawable ?? false) || !destination.isResolved)
  ) {
    status = 'unclaimable';
  } else if (balance > 0) {
    status = 'claimable';
  } else {
    status = 'accruing';
  }

  // --- Celebration (coin burst, haptic, toast) ---
  const pendingClaimRef = useRef<{
    amount: string;
    destinationName?: string;
  } | null>(null);

  // The toast waits for the coin rain to finish so the balance roll-up
  // (which runs alongside the rain) stays visible.
  const pendingToastRef = useRef<string | null>(null);

  const showPayoutToast = useCallback(
    (label: string) => {
      toastRef?.current?.showToast({
        variant: ToastVariants.Icon,
        labelOptions: [{ label }],
        iconName: ToastIconName.Confirmation,
        iconColor: theme.colors.success.default,
        hasNoTimeout: false,
      });
    },
    [theme, toastRef],
  );

  const celebrate = useCallback(
    (amount?: string, walletName?: string) => {
      const parsed = amount !== undefined ? Number(amount) : NaN;
      const amountLabel = Number.isFinite(parsed) ? formatUsd(parsed) : null;
      let label: string;
      if (amountLabel && walletName) {
        label = strings('card.card_home.cashback_panel.payout_toast_wallet', {
          amount: amountLabel,
          wallet: walletName,
        });
      } else if (amountLabel) {
        label = strings('card.card_home.cashback_panel.payout_toast', {
          amount: amountLabel,
        });
      } else {
        label = strings('card.card_home.cashback_panel.payout_toast_generic');
      }
      pendingToastRef.current = label;
      playSuccessNotification().catch(() => undefined);
      const done = () => {
        const pending = pendingToastRef.current;
        pendingToastRef.current = null;
        if (pending) {
          showPayoutToast(pending);
        }
      };
      if (onCelebrate) {
        onCelebrate(done);
      } else {
        done();
      }
    },
    [onCelebrate, showPayoutToast],
  );

  const failureLabel =
    labels?.failure ?? strings('card.card_home.cashback_panel.payout_failed');

  // The controller owns the claim outcome, so it survives leaving Card home.
  useEffect(() => {
    if (monitoringStatus === 'monitoring' || isWithdrawing) return;
    if (monitoringStatus === 'success') {
      const pending = pendingClaimRef.current;
      pendingClaimRef.current = null;
      celebrate(pending?.amount, pending?.destinationName);
      resetWithdraw();
      return;
    }
    const submitFailed =
      !!withdrawError &&
      !(withdrawError instanceof CardRedeemWithdrawalInProgressError);
    if (monitoringStatus === 'failed' || !!monitoringError || submitFailed) {
      pendingClaimRef.current = null;
      toastRef?.current?.showToast({
        variant: ToastVariants.Icon,
        labelOptions: [{ label: failureLabel }],
        iconName: ToastIconName.Danger,
        iconColor: theme.colors.error.default,
        hasNoTimeout: false,
      });
      resetWithdraw();
    }
  }, [
    celebrate,
    failureLabel,
    isWithdrawing,
    monitoringError,
    monitoringStatus,
    resetWithdraw,
    theme,
    toastRef,
    withdrawError,
  ]);

  // Tapping Claim pays out the full balance straight away (no wallet check:
  // the payout is a server call that needs no signature).
  const handleClaim = useCallback(() => {
    // Can't be claimed right now: explain in a sheet. No haptic, no claim.
    if (status === 'unclaimable') {
      onUnclaimable?.(labels?.actionUnavailable);
      return;
    }
    // A greyed pill (accruing, below minimum) never claims, so no haptic either.
    if (status !== 'claimable') return;
    fireImpact(ImpactMoment.PrimaryCTA);
    const amount = formatClaimAmount(balance);
    pendingClaimRef.current = { amount, destinationName };
    // Pays out the full balance; the pill shows its loading state.
    withdraw(amount);
  }, [
    balance,
    destinationName,
    labels?.actionUnavailable,
    onUnclaimable,
    status,
    withdraw,
  ]);

  const handleSetup = useCallback(() => {
    if (destination.isMoneyAccountDestination) {
      startLinkFlow(CASHBACK_MONEY_ACCOUNT_ORIGIN);
      return;
    }
    navigation.navigate(Routes.CARD.SPENDING_LIMIT, {
      flow: 'enable',
      ...(destination.delegationToken
        ? { selectedToken: destination.delegationToken }
        : {}),
    });
  }, [
    destination.delegationToken,
    destination.isMoneyAccountDestination,
    navigation,
    startLinkFlow,
  ]);

  // Lifetime card-spend cashback for the empty state, when the wallet has it
  // (the reward wallet doesn't return it yet, so the line stays hidden).
  const lifetimeEarned = Number(
    (wallet as { lifetimeEarned?: string } | null)?.lifetimeEarned,
  );
  const lifetimeEarnedLabel =
    Number.isFinite(lifetimeEarned) && lifetimeEarned > 0
      ? formatUsd(lifetimeEarned)
      : undefined;

  return (
    <CashbackPanel
      status={status}
      amountLabel={formatUsd(balance)}
      hasBalance={balance > 0}
      lifetimeEarnedLabel={lifetimeEarnedLabel}
      percentageLabel={formatCashbackRate(cashbackRateBps)}
      onClaim={handleClaim}
      onSetup={handleSetup}
    />
  );
};

/** Baanx mUSD back: the card reward wallet, claimed through Card. */
const BaanxCashbackPanel = (props: CardCashbackPanelProps) => {
  const source = useRedeemableWallet('cashback');
  return <CardCashbackPanelView {...props} source={source} />;
};

/** Immersve mUSD back: Rewards Money's card summary, claimed through Rewards. */
const ImmersveCashbackPanel = (props: CardCashbackPanelProps) => {
  const source = useImmersveCashbackWallet();
  return <CardCashbackPanelView {...props} source={source} />;
};

/**
 * One panel for every provider. The wrapper is chosen here so each source
 * hook stays unconditional.
 */
const CardCashbackPanel = (props: CardCashbackPanelProps) => {
  const providerId = useSelector(selectCardActiveProviderId);
  if (providerId === CardProviderIds.Immersve) {
    return <ImmersveCashbackPanel {...props} />;
  }
  return <BaanxCashbackPanel {...props} />;
};

export default CardCashbackPanel;
