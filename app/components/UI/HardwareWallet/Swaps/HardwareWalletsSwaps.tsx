import React, { useCallback, useEffect, useLayoutEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  Button,
  ButtonBaseSize,
  ButtonIcon,
  ButtonIconSize,
  ButtonVariant,
  IconName,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ConnectionStatus } from '@metamask/hw-wallet-sdk';

import Routes from '../../../../constants/navigation/Routes';
import { BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE } from '../../../../constants/bridge';
import { strings } from '../../../../../locales/i18n';
import Engine from '../../../../core/Engine';
import {
  selectHardwareWalletsSwaps,
  selectIsGasIncludedSTXSendBundleSupported,
} from '../../../../core/redux/slices/bridge';
import {
  HardwareWalletsSwapsStatus,
  HardwareWalletsSwapsStepKind,
  HardwareWalletsSwapsStepStatus,
} from './HardwareWalletsSwaps.state';
import { HardwareWalletsSwapsSelectorsIDs } from './HardwareWalletsSwaps.testIds';
import { selectSourceWalletAddress } from '../../../../selectors/bridge';
import { useBridgeSession } from '../../Bridge/hooks/useBridgeSession';
import type {
  AppNavigationProp,
  RootStackParamList,
} from '../../../../core/NavigationService/types';
import { useHardwareWallet } from '../../../../core/HardwareWallet';
import { useHwQrState } from './hooks/useHwQrState';
import { StepRow } from './StepRow';
import {
  getCameraScanStep,
  getDisplayScanStep,
  getTotalQrScans,
} from './step-helpers';
import useSubmitBridgeTx from '../../../../util/bridge/hooks/useSubmitBridgeTx';
import { HwSwapAnimation } from './HwSwapAnimation';
import {
  BridgeEntryPoint,
  Flow,
  resolveFlowStrategy,
  type HardwareWalletsSwapsRouteParams,
} from './flowStrategy';
import type { SubmitBridgeTxFn } from './useHardwareWalletSubmit';
import { useHwSwapLifecycle } from './useHwSwapLifecycle';
import CapsuleGlass from '../../../../component-library/components-temp/CapsuleGlass';

// Re-export so existing imports from './HardwareWalletsSwaps' keep working.
export type { SubmissionParams } from './flowStrategy';

type HardwareWalletsSwapsContentProps = Parameters<
  typeof resolveFlowStrategy
>[0] & {
  submitBridgeTx?: SubmitBridgeTxFn;
};

const HardwareWalletsSwapsContent = ({
  routeParams,
  bridgedWalletAddress,
  sourceAmount,
  sourceToken,
  destAmount,
  destToken,
  submitBridgeTx,
}: HardwareWalletsSwapsContentProps): React.JSX.Element => {
  const strategy = useMemo(
    () =>
      resolveFlowStrategy({
        routeParams,
        bridgedWalletAddress,
        sourceAmount,
        sourceToken,
        destAmount,
        destToken,
      }),
    [
      routeParams,
      bridgedWalletAddress,
      sourceAmount,
      sourceToken,
      destAmount,
      destToken,
    ],
  );
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const progress = useSelector(selectHardwareWalletsSwaps);

  const {
    connectionState,
    setForceHideBottomSheet,
    ensureDeviceReady,
    setPendingOperationAddress,
  } = useHardwareWallet();

  // useLayoutEffect: must flush forceHideBottomSheet=false before the
  // initial-submit useEffect calls ensureDeviceReady. With a regular
  // useEffect the state update doesn't propagate in the same batch, so the
  // provider still sees the stale hidden value and the connection bottom
  // sheet never shows on the first mount.
  useLayoutEffect(() => {
    setForceHideBottomSheet?.(
      connectionState.status === ConnectionStatus.AwaitingConfirmation,
    );
  }, [connectionState.status, setForceHideBottomSheet]);

  // Restore the sheet on unmount so other flows see it.
  useEffect(
    () => (): void => {
      setForceHideBottomSheet?.(false);
    },
    [setForceHideBottomSheet],
  );

  // Set the pending operation address synchronously on mount so the provider
  // can derive the wallet type (Ledger vs QR) BEFORE the initial-submit
  // useEffect calls ensureDeviceReady. Same timing rationale as the
  // forceHideBottomSheet useLayoutEffect above.
  useLayoutEffect(() => {
    if (!strategy.walletAddress) return;
    setPendingOperationAddress?.(strategy.walletAddress);
    return (): void => {
      setPendingOperationAddress?.(null);
    };
  }, [strategy.walletAddress, setPendingOperationAddress]);

  const { isQrHardwareWallet, showInlineQrSigning, pendingScanRequest } =
    useHwQrState({
      isEnabled: Boolean(strategy.walletAddress),
      currentStatus: progress.status,
      walletAddress: strategy.walletAddress,
    });

  // ── Flow state machine (initial submit, retry, cancel, done) ──────
  const {
    isRetrying,
    handleCancel,
    handleTryAgain,
    handleReconnect,
    handleDone,
  } = useHwSwapLifecycle({
    strategy,
    submitBridgeTx,
    ensureDeviceReady,
    setPendingOperationAddress,
    isQrHardwareWallet,
  });

  const isSigning = useMemo(() => {
    if (
      progress.status !== HardwareWalletsSwapsStatus.Waiting &&
      progress.status !== HardwareWalletsSwapsStatus.Submitted
    ) {
      return false;
    }
    const activeStep = progress.steps[progress.currentStep];
    return activeStep?.status === HardwareWalletsSwapsStepStatus.Signing;
  }, [progress.currentStep, progress.status, progress.steps]);

  const signingTitle = useMemo(() => {
    // QR wallets use a two-scan cycle per transaction (display + camera).
    // This title covers the display phase (Phase A); the camera phase
    // (Phase B) title lives in HwQrScanner. Scan-step math is centralised
    // in step-helpers to avoid bare "* 2" literals at every call site.
    if (isQrHardwareWallet) {
      return strings('bridge.hardware_wallet_progress.qr_display_step_text', {
        current: getDisplayScanStep(progress.currentStep || 0),
        total: getTotalQrScans(progress.totalSteps || 1),
      });
    }
    const totalSteps = progress.totalSteps || 1;
    return strings('bridge.hardware_wallet_progress.confirm_title', {
      current: (progress.currentStep || 0) + 1,
      total: totalSteps,
    });
  }, [progress.currentStep, progress.totalSteps, isQrHardwareWallet]);

  const isFinalQrCode = useMemo(
    () =>
      progress.steps.length > 0 &&
      progress.currentStep >= progress.steps.length - 1,
    [progress.currentStep, progress.steps],
  );

  const title = useMemo(() => {
    switch (progress.status) {
      case HardwareWalletsSwapsStatus.Submitted:
        return strings('bridge.hardware_wallet_progress.submitted_title');
      case HardwareWalletsSwapsStatus.Rejected:
        return strings('bridge.hardware_wallet_progress.rejected_title');
      case HardwareWalletsSwapsStatus.Failed:
        return strings('bridge.hardware_wallet_progress.failed_title');
      case HardwareWalletsSwapsStatus.Disconnected:
        return strings('bridge.hardware_wallet_progress.disconnected_title');
      case HardwareWalletsSwapsStatus.Waiting:
        return signingTitle;
      default:
        return null;
    }
  }, [progress.status, signingTitle]);

  const handleHeaderClose =
    progress.status === HardwareWalletsSwapsStatus.Submitted
      ? handleDone
      : handleCancel;

  const showRejectedActions =
    progress.status === HardwareWalletsSwapsStatus.Rejected ||
    progress.status === HardwareWalletsSwapsStatus.Failed;
  const showReconnect =
    progress.status === HardwareWalletsSwapsStatus.Disconnected;
  const showCancel = progress.status !== HardwareWalletsSwapsStatus.Submitted;
  const showDone = progress.status === HardwareWalletsSwapsStatus.Submitted;

  return (
    <SafeAreaView
      testID={HardwareWalletsSwapsSelectorsIDs.CONTAINER}
      style={tw`flex-1 bg-default`}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        justifyContent={BoxJustifyContent.Between}
        alignItems={BoxAlignItems.Center}
        padding={4}
      >
        <CapsuleGlass className="size-10 justify-center">
          <ButtonIcon
            iconName={IconName.Close}
            size={ButtonIconSize.Md}
            onPress={handleHeaderClose}
          />
        </CapsuleGlass>
        <Box className="size-10" />
      </Box>

      <ScrollView
        style={tw`flex-1`}
        contentContainerStyle={tw`px-4 pb-4`}
        showsVerticalScrollIndicator={false}
      >
        <HwSwapAnimation progress={progress} />

        <Text
          testID={HardwareWalletsSwapsSelectorsIDs.TITLE}
          variant={TextVariant.HeadingLg}
          className="mb-8"
        >
          {title}
        </Text>

        <Box>
          {progress.steps.map((step, index) => {
            const isFeeTransfer =
              step.kind === HardwareWalletsSwapsStepKind.FeeTransfer;
            return (
              <StepRow
                key={`${step.kind}-${index}`}
                step={step}
                index={index}
                isLast={index === progress.steps.length - 1}
                amount={strategy.displayedAmount}
                tokenSymbol={
                  isFeeTransfer
                    ? strategy.gasTokenSymbol
                    : strategy.displayedTokenSymbol
                }
                destAmount={
                  strategy.isSwap ? strategy.displayedDestAmount : undefined
                }
                destTokenSymbol={
                  strategy.isSwap
                    ? strategy.displayedDestTokenSymbol
                    : undefined
                }
                isQrWallet={
                  isQrHardwareWallet &&
                  step.status === HardwareWalletsSwapsStepStatus.Signing
                }
                pendingScanRequest={
                  step.status === HardwareWalletsSwapsStepStatus.Signing
                    ? pendingScanRequest
                    : undefined
                }
              />
            );
          })}
        </Box>
      </ScrollView>

      <Box gap={4} padding={4}>
        {showInlineQrSigning && isSigning ? (
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonBaseSize.Lg}
            isFullWidth
            testID={HardwareWalletsSwapsSelectorsIDs.SCAN_NEXT_QR_BUTTON}
            onPress={() =>
              // Scan-based numbering: each transaction has two scans
              // (display + camera). Pass the camera-phase scan step and
              // total scans so HwQrScanner shows the correct Phase B title.
              navigation.navigate(Routes.BRIDGE.HW_QR_SCANNER, {
                currentStep: getCameraScanStep(progress.currentStep),
                totalSteps: getTotalQrScans(progress.totalSteps),
                ...(strategy.isSendFlow ? { completeOnScan: true } : {}),
              })
            }
          >
            {strings(
              isFinalQrCode
                ? 'bridge.hardware_wallet_progress.scan_final_qr_code'
                : 'bridge.hardware_wallet_progress.scan_next_qr_code',
            )}
          </Button>
        ) : null}
        {showRejectedActions ? (
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonBaseSize.Lg}
            isFullWidth
            isDisabled={isRetrying}
            testID={HardwareWalletsSwapsSelectorsIDs.TRY_AGAIN_BUTTON}
            onPress={handleTryAgain}
          >
            {strings('hardware_wallet.common.try_again')}
          </Button>
        ) : null}
        {showReconnect ? (
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonBaseSize.Lg}
            isFullWidth
            isDisabled={isRetrying}
            testID={HardwareWalletsSwapsSelectorsIDs.RECONNECT_BUTTON}
            onPress={handleReconnect}
          >
            {strings('bridge.hardware_wallet_progress.reconnect')}
          </Button>
        ) : null}
        {showDone ? (
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonBaseSize.Lg}
            isFullWidth
            testID={HardwareWalletsSwapsSelectorsIDs.DONE_BUTTON}
            onPress={handleDone}
          >
            {strings('bridge.hardware_wallet_progress.done')}
          </Button>
        ) : null}
        {showCancel ? (
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonBaseSize.Lg}
            isFullWidth
            testID={HardwareWalletsSwapsSelectorsIDs.CANCEL_BUTTON}
            onPress={handleCancel}
          >
            {strings('hardware_wallet.common.cancel')}
          </Button>
        ) : null}
      </Box>
    </SafeAreaView>
  );
};

const HardwareWalletsSwapsQuickBuyAdapter = ({
  routeParams,
}: {
  routeParams: HardwareWalletsSwapsRouteParams;
}): React.JSX.Element => {
  const walletAddress = useSelector(selectSourceWalletAddress);
  const isStxEnabled = useSelector(selectIsGasIncludedSTXSendBundleSupported);
  const destToken =
    routeParams.submissionParams?.postTradeModalParams?.destToken;

  const submitQuickBuyTx = useCallback<SubmitBridgeTxFn>(
    async ({ quoteResponse }) => {
      if (!walletAddress) {
        throw new Error('Wallet address is not set');
      }

      const commonParams = {
        accountAddress: walletAddress,
        tokenSecurityTypeDestination: destToken?.securityData?.type ?? null,
        inputPrimaryDenomination: 'token_amount' as const,
        migrationPhase: BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE,
      };

      return quoteResponse.quote.intent
        ? await Engine.context.BridgeStatusController.submitIntent({
            ...commonParams,
            quoteResponse,
            location: undefined,
            abTests: undefined,
            activeAbTests: undefined,
            quotesReceivedContext: undefined,
          })
        : await Engine.context.BridgeStatusController.submitTx({
            ...commonParams,
            quoteResponses: [quoteResponse],
            isStxEnabled,
          });
    },
    [walletAddress, destToken, isStxEnabled],
  );

  return (
    <HardwareWalletsSwapsContent
      routeParams={routeParams}
      bridgedWalletAddress={walletAddress}
      submitBridgeTx={submitQuickBuyTx}
    />
  );
};

const HardwareWalletsSwapsBridgeAdapter = ({
  routeParams,
}: {
  routeParams?: HardwareWalletsSwapsRouteParams;
}): React.JSX.Element => {
  const {
    quoteParams: { srcAmount, srcToken, destToken, walletAddress },
  } = useBridgeSession();
  const { submitBridgeTx } = useSubmitBridgeTx();

  return (
    <HardwareWalletsSwapsContent
      routeParams={routeParams}
      bridgedWalletAddress={walletAddress}
      sourceAmount={srcAmount}
      sourceToken={srcToken}
      destToken={destToken}
      submitBridgeTx={submitBridgeTx}
    />
  );
};

export const HardwareWalletsSwaps = (): React.JSX.Element => {
  const { params: routeParams } =
    useRoute<RouteProp<RootStackParamList, 'HardwareWalletsSwaps'>>();

  // Keep Send completely decoupled from Bridge session context and submit hooks.
  if (routeParams?.flow === Flow.Send) {
    return <HardwareWalletsSwapsContent routeParams={routeParams} />;
  }

  // Quick Buy navigates to the root-stack screen outside BridgeSessionProvider
  // and passes its locked quote tokens/amounts via routeParams.submissionParams.
  if (routeParams?.bridgeEntryPoint === BridgeEntryPoint.QuickBuy) {
    return <HardwareWalletsSwapsQuickBuyAdapter routeParams={routeParams} />;
  }

  return <HardwareWalletsSwapsBridgeAdapter routeParams={routeParams} />;
};
