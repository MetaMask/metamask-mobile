import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import type { Hex } from '@metamask/byte-utils';
import { selectPendingTradeConfiguration } from '@metamask/perps-controller';
import Engine from '../../../../../core/Engine';
import { usePerpsSelector } from '../../hooks/usePerpsSelector';
import { useIsMoneyAccountPaymentOverride } from '../../../../Views/confirmations/hooks/pay/useIsMoneyAccountPaymentOverride';
import { useTransactionPayToken } from '../../../../Views/confirmations/hooks/pay/useTransactionPayToken';
import { usePerpsPayWithToken } from '../../hooks/useIsPerpsBalanceSelected';
import { useDefaultPayWithTokenWhenNoPerpsBalance } from '../../hooks/useDefaultPayWithTokenWhenNoPerpsBalance';
import { selectEvmAssetIdEncoder } from '../../../../../selectors/assets/assets-controller';
import { isSameAssetId } from '../../../../../util/transactions/payment-token';

/**
 * Seeds the Perps pay-with token for an order. Pass `disabled` for orders
 * funded from the venue balance (no deposit), which must neither apply a wallet
 * token nor reset the user's saved selection.
 *
 * @param initialAsset - Asset the order is for.
 * @param options - Hook options.
 * @param options.disabled - Skip every side effect.
 */
export function useInitPerpsPaymentToken(
  initialAsset: string,
  { disabled = false }: { disabled?: boolean } = {},
) {
  const { payToken, setPayToken } = useTransactionPayToken();
  const encodeAssetId = useSelector(selectEvmAssetIdEncoder);
  const selectedPaymentToken = usePerpsPayWithToken();
  const defaultPayTokenWhenNoPerpsBalance =
    useDefaultPayWithTokenWhenNoPerpsBalance(initialAsset);
  // Paying from the Money Account owns the pay token (mUSD on Monad). Letting
  // the allowlist default run would overwrite it and silently switch the
  // funding source back to the EOA.
  const isMoneyAccountSelected = useIsMoneyAccountPaymentOverride();

  const pendingConfig = usePerpsSelector((state) =>
    selectPendingTradeConfiguration(state, initialAsset),
  );
  const pendingConfigSelectedPaymentToken = pendingConfig?.selectedPaymentToken;

  const appliedPendingTokenRef = useRef<
    { address: string; chainId: string } | null | undefined
  >(undefined);
  const prevInitialAssetRef = useRef(initialAsset);
  if (prevInitialAssetRef.current !== initialAsset) {
    prevInitialAssetRef.current = initialAsset;
    appliedPendingTokenRef.current = undefined;
  }

  useEffect(() => {
    if (disabled) return undefined;
    return () => {
      Engine.context.PerpsController?.setSelectedPaymentToken?.(null);
    };
  }, [initialAsset, disabled]);

  useEffect(() => {
    if (
      disabled ||
      isMoneyAccountSelected ||
      pendingConfigSelectedPaymentToken != null ||
      appliedPendingTokenRef.current != null
    )
      return;

    const defaultToken = defaultPayTokenWhenNoPerpsBalance;
    if (defaultToken != null) {
      appliedPendingTokenRef.current = {
        address: defaultToken.address,
        chainId: defaultToken.chainId,
      };
      setPayToken({
        assetId: encodeAssetId({
          address: defaultToken.address as Hex,
          chainId: defaultToken.chainId as Hex,
        }),
      });
      Engine.context.PerpsController?.setSelectedPaymentToken?.({
        description: defaultToken.description,
        address: defaultToken.address as Hex,
        chainId: defaultToken.chainId as Hex,
      });

      return;
    }

    if (appliedPendingTokenRef.current === null) return;
    appliedPendingTokenRef.current = null;
    Engine.context.PerpsController?.setSelectedPaymentToken?.(null);
  }, [
    disabled,
    isMoneyAccountSelected,
    pendingConfigSelectedPaymentToken,
    defaultPayTokenWhenNoPerpsBalance,
    encodeAssetId,
    setPayToken,
  ]);

  useEffect(() => {
    if (
      disabled ||
      isMoneyAccountSelected ||
      !pendingConfigSelectedPaymentToken
    )
      return;

    const pendingAddr = pendingConfigSelectedPaymentToken.address;
    const pendingChainId = pendingConfigSelectedPaymentToken.chainId;
    const alreadyApplied =
      appliedPendingTokenRef.current !== undefined &&
      (appliedPendingTokenRef.current === null
        ? false
        : appliedPendingTokenRef.current.address === pendingAddr &&
          appliedPendingTokenRef.current.chainId === pendingChainId);
    if (alreadyApplied) return;

    appliedPendingTokenRef.current = {
      address: pendingAddr,
      chainId: pendingChainId,
    };

    const pendingAssetId = encodeAssetId({
      address: pendingAddr as Hex,
      chainId: pendingChainId as Hex,
    });

    if (
      !isSameAssetId(payToken?.assetId, pendingAssetId) ||
      selectedPaymentToken?.address !== pendingAddr ||
      selectedPaymentToken?.chainId !== pendingChainId
    ) {
      setPayToken({ assetId: pendingAssetId });

      Engine.context.PerpsController?.setSelectedPaymentToken?.({
        description: pendingConfigSelectedPaymentToken.description,
        address: pendingAddr as Hex,
        chainId: pendingChainId as Hex,
      });
    }
  }, [
    disabled,
    initialAsset,
    isMoneyAccountSelected,
    payToken,
    pendingConfigSelectedPaymentToken,
    encodeAssetId,
    setPayToken,
    selectedPaymentToken,
  ]);
}
