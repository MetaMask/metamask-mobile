import React, { useCallback, useMemo, useRef } from 'react';
import {
  BottomSheet,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import { Hex } from '@metamask/utils';
import { useSelector } from 'react-redux';
import { StackActions, useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import { useParams } from '../../../../../../util/navigation/navUtils';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPayWithdraw } from '../../../hooks/pay/useTransactionPayWithdraw';
import { useWithdrawTokenFilter } from '../../../hooks/pay/useWithdrawTokenFilter';
import { strings } from '../../../../../../../locales/i18n';
import { Asset } from '../../send/asset';
import {
  AssetType,
  isHighlightedItemInAssetList,
  isHighlightedItemOutsideAssetList,
  TokenListItem,
} from '../../../types/token';
import {
  useTransactionPayFiatPayment,
  useTransactionPayRequiredTokens,
} from '../../../hooks/pay/useTransactionPayData';
import { getAvailableTokens } from '../../../utils/transaction-pay';
import { useTransactionPayBlockedTokens } from '../../../hooks/pay/useTransactionPayBlockedTokens';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { isTransactionPayWithdraw } from '../../../utils/transaction';
import {
  HIDE_NETWORK_FILTER_TYPES,
  MONEY_ACCOUNT_DEPOSIT_TYPES,
  PERPS_DEPOSIT_AND_ORDER_TYPES,
} from '../../../constants/confirmations';
import { usePerpsBalanceTokenFilter } from '../../../../../UI/Perps/hooks/usePerpsBalanceTokenFilter';
import { usePerpsPaymentToken } from '../../../../../UI/Perps/hooks/usePerpsPaymentToken';
import { markPerpsPaymentTokenSelection } from '../../../../../UI/Perps/utils/perpsPaymentTokenSelection';
import { usePredictBalanceTokenFilter } from '../../../../../UI/Predict/hooks/usePredictBalanceTokenFilter';
import { usePredictPaymentToken } from '../../../../../UI/Predict/hooks/usePredictPaymentToken';
import { usePayWithNoFeeToken } from '../../../hooks/pay/usePayWithNoFeeToken';
import { useClearPaymentOverride } from '../../../hooks/pay/sections/useClearPaymentOverride';
import { useEnsurePayToken } from '../../../hooks/tokens/useEnsurePayToken';
import { selectEvmAssetIdEncoder } from '../../../../../../selectors/assets/assets-controller';
import { selectMetaMaskPayTokensFlags } from '../../../../../../selectors/featureFlagController/confirmations';
import BottomSheetHeaderGlass from '../../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useIsGlassHeader } from '../../../../../hooks/useIsGlassHeader';
import { isSameAssetId } from '../../../../../../util/transactions/payment-token';
import { DepositPayWithPicker } from './deposit-pay-with-picker';

export interface PayWithModalParams {
  /**
   * When > 1, PayWithModal owns navigation on close by dispatching
   * `StackActions.pop(N)` atomically instead of relying on BottomSheet's
   * `goBack` callback. Set to 2 by the new Pay With bottom sheet's "Other
   * assets" launcher so picking a token pops both this modal AND the bottom
   * sheet underneath in a single navigator dispatch — avoids the Android
   * view-hierarchy race that crashes with `IllegalStateException` on two
   * adjacent pops.
   */
  dismissOnSelectCount?: number;
}

export function PayWithModal() {
  const isGlassHeader = useIsGlassHeader();
  const navigation = useNavigation<AppNavigationProp>();
  const { dismissOnSelectCount = 1 } = useParams<PayWithModalParams>({});
  const transactionMeta = useTransactionMetadataRequest();
  const hideNetworkFilter = hasTransactionType(
    transactionMeta,
    HIDE_NETWORK_FILTER_TYPES,
  );
  const { payToken, setPayToken } = useTransactionPayToken();
  const encodeAssetId = useSelector(selectEvmAssetIdEncoder);
  const { isWithdraw } = useTransactionPayWithdraw();
  const requiredTokens = useTransactionPayRequiredTokens();
  const fiatPayment = useTransactionPayFiatPayment();
  const bottomSheetRef = useRef<BottomSheetRef>(null);
  const { onPaymentTokenChange: onPerpsPaymentTokenChange } =
    usePerpsPaymentToken();
  const perpsBalanceTokenFilter = usePerpsBalanceTokenFilter();
  const withdrawTokenFilter = useWithdrawTokenFilter();
  const blockedTokens = useTransactionPayBlockedTokens();
  const { minimumUsableTokenBalance } = useSelector(
    selectMetaMaskPayTokensFlags,
  );
  const {
    onPaymentTokenChange: onPredictPaymentTokenChange,
    resetSelectedPaymentToken,
  } = usePredictPaymentToken();
  const isPerpsDepositAndOrder = hasTransactionType(
    transactionMeta,
    PERPS_DEPOSIT_AND_ORDER_TYPES,
  );
  const isPredictContext = hasTransactionType(transactionMeta, [
    TransactionType.predictDepositAndOrder,
  ]);

  const predictBalanceTokenFilter = usePredictBalanceTokenFilter(
    isPredictContext,
    isPredictContext ? resetSelectedPaymentToken : undefined,
  );
  const ensurePayToken = useEnsurePayToken();
  const clearPaymentOverride = useClearPaymentOverride();

  const isMoneyAccount = hasTransactionType(transactionMeta, [
    ...MONEY_ACCOUNT_DEPOSIT_TYPES,
    TransactionType.moneyAccountWithdraw,
  ]);
  const { renderNoFeeTag } = usePayWithNoFeeToken();
  const tagRenderers = useMemo(
    () => (isMoneyAccount ? [renderNoFeeTag] : undefined),
    [isMoneyAccount, renderNoFeeTag],
  );

  const close = useCallback((onClosed?: () => void) => {
    // Called after the bottom sheet's closing animation completes.
    bottomSheetRef.current?.onCloseBottomSheet(onClosed);
  }, []);

  const handleClose = useCallback(() => {
    if (dismissOnSelectCount > 1) {
      close(() => navigation.goBack());
    } else {
      close();
    }
  }, [close, dismissOnSelectCount, navigation]);

  const wrapHighlightedItemCallbacks = useCallback(
    (items: TokenListItem[]): TokenListItem[] =>
      items.map((item) => {
        if (
          isHighlightedItemInAssetList(item) ||
          isHighlightedItemOutsideAssetList(item)
        ) {
          return {
            ...item,
            action: () => close(item.action),
            actions: item.actions?.map((actionItem) => ({
              ...actionItem,
              onPress: () => close(actionItem.onPress),
            })),
          };
        }

        return item;
      }),
    [close],
  );

  const getAssetId = useCallback(
    (token: AssetType) =>
      // Held tokens carry their `AssetsController` key; allowlisted withdraw
      // tokens the user does not hold yet are resolved from chain and address.
      token.caipAssetId ??
      encodeAssetId({
        address: token.address as Hex,
        chainId: token.chainId as Hex,
      }),
    [encodeAssetId],
  );

  const handleTokenSelect = useCallback(
    (token: AssetType, dismiss = close) => {
      const assetId = getAssetId(token);
      // An explicit token selection always replaces any dedicated payment
      // override (e.g. Money Account). This is deliberately done here rather
      // than when the picker is opened, so closing the picker without
      // choosing a token leaves the previous selection intact.
      if (isSameAssetId(payToken?.assetId, assetId)) {
        dismiss(() => {
          clearPaymentOverride();
          if (dismissOnSelectCount > 1) {
            navigation.dispatch(StackActions.pop(dismissOnSelectCount));
          }
        });
        return;
      }

      const onClosed = async () => {
        clearPaymentOverride();

        if (dismissOnSelectCount > 1) {
          navigation.dispatch(StackActions.pop(dismissOnSelectCount));
        }

        if (isPerpsDepositAndOrder) {
          // Selecting a token via this nested picker is an explicit Perps
          // selection — mark it so PerpsPayRow doesn't misread the sheet close
          // as a dismissal (even when the token identity is unchanged).
          markPerpsPaymentTokenSelection();
          onPerpsPaymentTokenChange(token);
          return;
        }

        if (isPredictContext) {
          onPredictPaymentTokenChange(token);
          return;
        }

        // Ensure the token is registered in unified assets state so the pay
        // controller can resolve its metadata (symbol, decimals, balance) —
        // otherwise it throws "Payment token not found".
        // Must complete before setPayToken so the controller can find the token.
        if (isWithdraw && token.balance === '0' && !token.isNative) {
          await ensurePayToken({
            address: token.address as Hex,
            chainId: token.chainId as Hex,
            symbol: token.symbol,
            decimals: token.decimals,
            name: token.name,
          });
        }

        setPayToken({ assetId });
      };

      dismiss(onClosed);
    },
    [
      clearPaymentOverride,
      close,
      dismissOnSelectCount,
      getAssetId,
      ensurePayToken,
      isPerpsDepositAndOrder,
      isPredictContext,
      isWithdraw,
      navigation,
      onPerpsPaymentTokenChange,
      onPredictPaymentTokenChange,
      payToken,
      setPayToken,
    ],
  );

  const tokenFilter = useCallback(
    (tokens: AssetType[]): TokenListItem[] => {
      if (isTransactionPayWithdraw(transactionMeta)) {
        return withdrawTokenFilter(tokens);
      }

      // Standard deposit/payment token filtering
      const availableTokens = getAvailableTokens({
        blockedTokens,
        fiatPayment,
        minimumUsableTokenBalance,
        payToken,
        requiredTokens,
        tokens,
      });

      let filteredTokens: TokenListItem[] = availableTokens;

      if (
        hasTransactionType(transactionMeta, [
          TransactionType.perpsDepositAndOrder,
        ])
      ) {
        filteredTokens = perpsBalanceTokenFilter(availableTokens);
      } else if (isPredictContext) {
        filteredTokens = predictBalanceTokenFilter(availableTokens);
      }

      return wrapHighlightedItemCallbacks(filteredTokens);
    },
    [
      blockedTokens,
      fiatPayment,
      isPredictContext,
      minimumUsableTokenBalance,
      payToken,
      perpsBalanceTokenFilter,
      predictBalanceTokenFilter,
      requiredTokens,
      transactionMeta,
      withdrawTokenFilter,
      wrapHighlightedItemCallbacks,
    ],
  );

  const modalTitle = strings('pay_with_modal.modal_title');

  const fullPicker = (
    <BottomSheet
      isFullscreen
      ref={bottomSheetRef}
      keyboardAvoidingViewEnabled={false}
      goBack={dismissOnSelectCount <= 1 ? () => navigation.goBack() : undefined}
      onClose={(hasCallback) => {
        // Swipe/overlay/back-button dismiss: navigate back manually.
        // X button or token selection: postCallback handles it (hasCallback=true).
        if (!hasCallback && dismissOnSelectCount > 1) {
          navigation.goBack();
        }
      }}
    >
      <BottomSheetHeaderGlass isGlass={isGlassHeader} onClose={handleClose}>
        {modalTitle}
      </BottomSheetHeaderGlass>
      <Asset
        includeNoBalance
        hideNfts
        hideHeader
        tokenFilter={tokenFilter}
        tagRenderers={tagRenderers}
        onTokenSelect={handleTokenSelect}
        hideNetworkFilter={hideNetworkFilter}
      />
    </BottomSheet>
  );

  if (
    !isWithdraw &&
    !fiatPayment?.selectedPaymentMethodId &&
    (transactionMeta?.type === TransactionType.perpsDeposit ||
      transactionMeta?.type === TransactionType.predictDeposit)
  ) {
    return (
      <DepositPayWithPicker
        title={modalTitle}
        fullPicker={fullPicker}
        filterTokens={tokenFilter}
        getAssetId={getAssetId}
        selectedAssetId={payToken?.assetId}
        onCancel={navigation.goBack}
        onSelect={(token) =>
          handleTokenSelect(token, (onClosed) => {
            if (dismissOnSelectCount <= 1) {
              navigation.goBack();
            }
            onClosed?.();
          })
        }
      />
    );
  }

  return fullPicker;
}
