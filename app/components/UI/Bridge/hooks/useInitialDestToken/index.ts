import {
  setDestToken,
  selectBridgeViewMode,
  selectDestToken,
  selectSourceToken,
  selectBip44DefaultPair,
} from '../../../../../core/redux/slices/bridge';
import { useDispatch, useSelector } from 'react-redux';
import {
  getDefaultDestToken,
  getNativeSourceToken,
} from '../../utils/tokenUtils';
import { selectChainId } from '../../../../../selectors/networkController';
import { BridgeViewMode, BridgeToken, TokenSelectorType } from '../../types';
import { BtcScope, SolScope } from '@metamask/keyring-api';
import { useEffect, useRef, useState } from 'react';
import { useBridgeMoneyToken } from '../useBridgeMoneyToken';
import { useMoneyAsDefaultDestinationAbTest } from '../useMoneyAsDefaultDestinationAbTest';
import {
  MONEY_AS_DEFAULT_DEST_READY_TIMEOUT_MS,
  useMoneyAsDefaultDestReady,
} from '../useMoneyAsDefaultDestReady';
import { useSwapsFeatureId } from '../useSwapsFeatureId';

// Need to pass in the initial source token to avoid a race condition with useInitialSourceToken
// Can't just use selectSourceToken because of race condition
export const useInitialDestToken = (
  initialSourceToken?: BridgeToken,
  initialDestToken?: BridgeToken,
  initializationKey?: string,
) => {
  const dispatch = useDispatch();
  const selectedChainId = useSelector(selectChainId);
  const bridgeViewMode = useSelector(selectBridgeViewMode);
  const destToken = useSelector(selectDestToken);
  const sourceToken = useSelector(selectSourceToken);
  const bip44DefaultPair = useSelector(selectBip44DefaultPair);
  const featureId = useSwapsFeatureId();
  const { shouldUseMoneyAsDefaultDest } = useMoneyAsDefaultDestinationAbTest();
  const isMoneyDestReady = useMoneyAsDefaultDestReady();
  const moneyToken = useBridgeMoneyToken({
    type: TokenSelectorType.Dest,
    featureId,
  });
  const hasInitializedRef = useRef(false);
  const initializationKeyRef = useRef<string | undefined>(undefined);
  const [hasMoneyDestTimedOut, setHasMoneyDestTimedOut] = useState(false);

  const isSwap =
    bridgeViewMode === BridgeViewMode.Swap ||
    bridgeViewMode === BridgeViewMode.Unified;

  useEffect(() => {
    if (!isSwap || isMoneyDestReady || hasMoneyDestTimedOut) {
      return;
    }
    const timeoutId = setTimeout(() => {
      setHasMoneyDestTimedOut(true);
    }, MONEY_AS_DEFAULT_DEST_READY_TIMEOUT_MS);
    return () => clearTimeout(timeoutId);
  }, [isSwap, isMoneyDestReady, hasMoneyDestTimedOut]);

  useEffect(() => {
    if (
      hasInitializedRef.current &&
      initializationKeyRef.current === initializationKey
    ) {
      return;
    }

    if (initialDestToken) {
      hasInitializedRef.current = true;
      initializationKeyRef.current = initializationKey;
      dispatch(setDestToken(initialDestToken));
      return;
    }

    if (bridgeViewMode === undefined) {
      return;
    }

    if (isSwap && !isMoneyDestReady && !hasMoneyDestTimedOut) {
      return;
    }

    hasInitializedRef.current = true;
    initializationKeyRef.current = initializationKey;

    // If dest token is already set in Redux (pre-populated before navigation), skip initialization
    if (destToken) {
      return;
    }

    // The default dest belongs to the source token's network. Prefer the token
    // coming in on the route (which useInitialSourceToken is about to apply)
    // and fall back to the one already in Redux, e.g. when this view remounts
    // after a sibling Bridge tab anchored the source to a different chain.
    const effectiveSourceToken = initialSourceToken ?? sourceToken;

    if (
      isSwap &&
      shouldUseMoneyAsDefaultDest &&
      moneyToken &&
      !effectiveSourceToken?.isMoneyToken
    ) {
      dispatch(setDestToken(moneyToken));
      return;
    }

    // Entering Swaps NOT from asset details page or deeplink. The pair's dest
    // asset sits on a fixed chain, so it's only a valid destination while
    // useInitialSourceToken is going to apply the pair's source asset too,
    // which it only does when no source token is anchored anywhere yet.
    if (!initialDestToken && !effectiveSourceToken) {
      if (isSwap && bip44DefaultPair && !destToken) {
        dispatch(setDestToken(bip44DefaultPair.destAsset));
        return;
      }
    }

    // Use BIP44 default pair for Bitcoin source token (i.e. entered Swaps from Bitcoin Asset Details page)
    if (effectiveSourceToken?.chainId === BtcScope.Mainnet) {
      if (bip44DefaultPair && !destToken) {
        dispatch(setDestToken(bip44DefaultPair.destAsset));
        return;
      }
    }

    const destTokenTargetChainId =
      effectiveSourceToken?.chainId ?? selectedChainId;
    let defaultDestToken = getDefaultDestToken(destTokenTargetChainId);

    // If the source token is the same as the default dest token, set the default dest token to the native token
    if (
      destTokenTargetChainId === SolScope.Mainnet &&
      effectiveSourceToken?.address === defaultDestToken?.address
    ) {
      // Solana addresses are case sensitive
      defaultDestToken = getNativeSourceToken(destTokenTargetChainId);
    } else if (
      destTokenTargetChainId !== SolScope.Mainnet &&
      effectiveSourceToken?.address?.toLowerCase() ===
        defaultDestToken?.address?.toLowerCase()
    ) {
      // EVM addresses are NOT case sensitive
      defaultDestToken = getNativeSourceToken(destTokenTargetChainId);
    }

    if (
      isSwap &&
      !destToken &&
      defaultDestToken &&
      effectiveSourceToken?.address !== defaultDestToken.address
    ) {
      dispatch(setDestToken(defaultDestToken));
    }
  }, [
    bridgeViewMode,
    initialDestToken,
    initializationKey,
    dispatch,
    initialSourceToken,
    sourceToken,
    selectedChainId,
    destToken,
    isSwap,
    bip44DefaultPair,
    shouldUseMoneyAsDefaultDest,
    moneyToken,
    isMoneyDestReady,
    hasMoneyDestTimedOut,
  ]);
};
