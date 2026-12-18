import { useCallback } from 'react';
import { createProjectLogger } from '@metamask/utils';
import { TransactionType } from '@metamask/transaction-controller';
import BigNumber from 'bignumber.js';
import { strings } from '../../../../../../locales/i18n';
import {
  useHeadlessBuy,
  type HeadlessBuyError,
} from '../../../../UI/Ramp/headless';
import type { Quote } from '../../../../UI/Ramp/types';
import {
  RAMP_SURFACE,
  type RampSurface,
} from '../../../../UI/Ramp/types/depositAnalytics';
import Engine from '../../../../../core/Engine';
import { getTransactionPayFiatTestOptions } from '../../../../../util/environment';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import {
  useTransactionPayFiatPayment,
  useTransactionPayTotals,
} from './useTransactionPayData';

import { useConfirmationContext } from '../../context/confirmation-context';

const log = createProjectLogger('fiat-confirm');
const FIAT_TEST_FUNDING_SOURCE_ORDER_ID = 'fiat-test-funding-source';

/**
 * Maps a confirmation transaction type to the headless ramps `ramp_surface`
 * (TRAM-3623). Only deposit flows routed through the headless buy belong here.
 * Withdraw types are intentionally omitted: not money/perps/prediction
 * deposits, so they get an `undefined` surface.
 */
const TRANSACTION_TYPE_TO_RAMP_SURFACE: Partial<
  Record<TransactionType, RampSurface>
> = {
  [TransactionType.membershipSubscription]: RAMP_SURFACE.MONEY_ACCOUNT,
  [TransactionType.moneyAccountDeposit]: RAMP_SURFACE.MONEY_ACCOUNT,
  [TransactionType.perpsDeposit]: RAMP_SURFACE.PERPS,
  [TransactionType.predictDeposit]: RAMP_SURFACE.PREDICTION,
};

export function useFiatConfirm() {
  const transactionMetadata = useTransactionMetadataRequest();
  const fiatPayment = useTransactionPayFiatPayment();
  const {
    setHeadlessBuyError,
    setIsConfirmationSubmitting,
    setIsHeadlessBuyInProgress,
  } = useConfirmationContext();
  const { startHeadlessBuy } = useHeadlessBuy();
  const totals = useTransactionPayTotals();

  const isFiatPaymentSelected = Boolean(fiatPayment?.selectedPaymentMethodId);
  const orderId = fiatPayment?.orderId as string | undefined;
  const fiatTestOptions = getTransactionPayFiatTestOptions();

  const onFiatConfirm = useCallback(() => {
    const rampsQuote = fiatPayment?.rampsQuote as Quote | undefined;
    const assetId = fiatPayment?.caipAssetId as string | undefined;
    const amountFiat = Number(fiatPayment?.amountFiat);

    if (!rampsQuote || !assetId || !amountFiat) {
      setIsConfirmationSubmitting(false);
      log('Fiat payment missing required data', {
        hasQuote: Boolean(rampsQuote),
        assetId,
        amountFiat,
      });
      return;
    }

    setHeadlessBuyError(undefined);

    if (fiatTestOptions?.testFundingSource) {
      setIsHeadlessBuyInProgress(false);

      if (!transactionMetadata?.id) {
        setIsConfirmationSubmitting(false);
        log('Fiat test funding source missing transaction metadata');
        return;
      }

      Engine.context.TransactionPayController.updateFiatPayment({
        transactionId: transactionMetadata.id,
        callback: (fp) => {
          fp.orderId = FIAT_TEST_FUNDING_SOURCE_ORDER_ID;
        },
      });

      return;
    }

    setIsHeadlessBuyInProgress(true);
    let orderCreated = false;

    // Fee-on-top: the on-ramp adds its provider fee on top of what we request,
    // so subtract that fee from the total to get the amount to buy. The user is
    // charged the full total (entered amount plus fees).
    const totalAmountToBuy = new BigNumber(totals?.total?.usd ?? 0)
      .minus(new BigNumber(totals?.fees.providerFiat?.usd ?? 0))
      .toNumber();

    // `rampSurface` is analytics-only; it does not filter the quote.
    const rampSurface = transactionMetadata?.type
      ? TRANSACTION_TYPE_TO_RAMP_SURFACE[transactionMetadata.type]
      : undefined;

    try {
      startHeadlessBuy(
        {
          quote: rampsQuote,
          assetId,
          amount: totalAmountToBuy,
          paymentMethodId: fiatPayment?.selectedPaymentMethodId,
          currency: 'USD',
          walletAddress: transactionMetadata?.txParams?.from,
          rampSurface,
        },
        {
          onOrderCreated: (orderIdFromCallback) => {
            if (!transactionMetadata?.id) {
              return;
            }
            orderCreated = true;
            Engine.context.TransactionPayController.updateFiatPayment({
              transactionId: transactionMetadata.id,
              callback: (fp) => {
                fp.orderId = orderIdFromCallback;
              },
            });
          },
          onError: (error: HeadlessBuyError) => {
            if (!orderCreated) {
              setIsConfirmationSubmitting(false);
            }
            setIsHeadlessBuyInProgress(false);
            setHeadlessBuyError(
              error.message ??
                strings('alert_system.headless_buy_error.message'),
            );
          },
          onClose: () => {
            if (!orderCreated) {
              setIsConfirmationSubmitting(false);
            }
            setIsHeadlessBuyInProgress(false);
            setHeadlessBuyError(undefined);
          },
        },
      );
    } catch (error) {
      // Defense in depth: the real startHeadlessBuy reports via onError and
      // does not throw, but mocks or future callers that throw would still
      // leave the preparing spinner on without this catch.
      setIsConfirmationSubmitting(false);
      setIsHeadlessBuyInProgress(false);
      setHeadlessBuyError(
        error instanceof Error
          ? error.message
          : strings('alert_system.headless_buy_error.message'),
      );
    }
  }, [
    fiatTestOptions?.testFundingSource,
    fiatPayment,
    setHeadlessBuyError,
    setIsConfirmationSubmitting,
    setIsHeadlessBuyInProgress,
    startHeadlessBuy,
    totals,
    transactionMetadata?.id,
    transactionMetadata?.txParams?.from,
    transactionMetadata?.type,
  ]);

  return { onFiatConfirm, isFiatPaymentSelected, orderId };
}
