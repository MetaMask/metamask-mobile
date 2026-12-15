import React, { ReactNode, useEffect, useMemo } from 'react';
import {
  BackHandler,
  StyleProp,
  TouchableWithoutFeedback,
  View,
  ViewStyle,
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useNavigation } from '@react-navigation/native';
import type { PerpsProviderType } from '@metamask/perps-controller';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../constants/confirmations';

import { ConfirmationUIType } from '../../ConfirmationView.testIds';
import {
  BottomSheet,
  Box,
  Spinner,
} from '@metamask/design-system-react-native';
import { useStyles } from '../../../../../component-library/hooks';
import { UnstakeConfirmationViewProps } from '../../../../UI/Stake/Views/UnstakeConfirmationView/UnstakeConfirmationView.types';
import useApprovalRequest from '../../hooks/useApprovalRequest';
import { ConfirmationFirstFrameProvider } from '../../context/confirmation-first-frame-context';
import { ConfirmationContextProvider } from '../../context/confirmation-context';
import { QRHardwareContextProvider } from '../../context/qr-hardware-context';
import { useConfirmReject } from '../../hooks/useConfirmReject';
import { useConfirmationLoadMetrics } from '../../hooks/metrics/useConfirmationLoadMetrics';
import { useTrackSignatureRequested } from '../../hooks/signatures/useSignatureMetrics';
import { useFullScreenConfirmation } from '../../hooks/ui/useFullScreenConfirmation';
import { ConfirmationAssetPollingProvider } from '../confirmation-asset-polling-provider/confirmation-asset-polling-provider';
import AlertBanner from '../alert-banner';
import Info from '../info-root';
import Title from '../title';
import { Footer, FooterSkeleton } from '../footer';
import styleSheet from './confirm-component.styles';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { PREDICT_STANDALONE_DEPOSIT_TYPES } from '../../../../../constants/predict-transactions';
import { Hex } from '@metamask/utils';
import type { MoneyAccountDepositIntent } from '../../../../UI/Money/utils/moneyAccountDepositIntent';
import { useParams } from '../../../../../util/navigation/navUtils';
import AnimatedSpinner, { SpinnerSize } from '../../../../UI/AnimatedSpinner';
import {
  AdvancedCustomAmountInfoSkeleton,
  CustomAmountInfoSkeleton,
  PrefillCustomAmountInfoSkeleton,
} from '../info/custom-amount-info';
import {
  SafeAreaView,
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useTransactionMetadataRequest } from '../../hooks/transactions/useTransactionMetadataRequest';
import { PredictClaimInfoSkeleton } from '../info/predict-claim-info';
import { TransferInfoSkeleton } from '../info/transfer/transfer';
import { MmPayDebugFloatingButton } from '../modals/mm-pay-debug-modal/mm-pay-debug-floating-button';
import { ConfirmationAlerts } from '../alerts/confirmation-alerts';
import { ConfirmationAlertMetrics } from '../alerts/confirmation-alert-metrics';

const DEFAULT_BOTTOM_SHEET_HEIGHT = 60;

const TRANSACTION_TYPES_DISABLE_SCROLL = [TransactionType.predictClaim];

const FIRST_FRAME_TRANSACTION_TYPES = [...MONEY_ACCOUNT_DEPOSIT_TYPES];

const TRANSACTION_TYPES_DISABLE_ALERT_BANNER = [
  TransactionType.perpsDeposit,
  TransactionType.perpsLighterDeposit,
  TransactionType.perpsDepositAndOrder,
  TransactionType.perpsLighterDepositAndOrder,
  TransactionType.perpsWithdraw,
  TransactionType.perpsLighterWithdraw,
  ...PREDICT_STANDALONE_DEPOSIT_TYPES,
  TransactionType.predictWithdraw,
  ...MONEY_ACCOUNT_DEPOSIT_TYPES,
  TransactionType.moneyAccountWithdraw,
];

export enum ConfirmationLoader {
  Default = 'default',
  CustomAmount = 'customAmount',
  AdvancedCustomAmount = 'advancedCustomAmount',
  PrefillCustomAmount = 'prefillCustomAmount',
  PredictClaim = 'predictClaim',
  Transfer = 'transfer',
}

export enum PayWithOption {
  MoneyAccount = 'money_account',
}

/**
 * The surface a confirmation was opened from, for the cases where the
 * post-confirmation landing has to differ from the default for that
 * transaction type.
 */
export enum ConfirmationLaunchSource {
  /**
   * A Rewards campaign. The pushed Rewards stack sits underneath the
   * confirmation, so the landing preserves it rather than switching tabs.
   */
  Rewards = 'rewards',
  /**
   * Money home, itself already pushed over a Rewards campaign by an earlier
   * deposit. That screen is still on the stack underneath the confirmation, so
   * the landing returns to it instead of stacking a second copy on top.
   */
  RewardsMoneyHome = 'rewards-money-home',
  /**
   * The adjust-margin sheet. That sheet stays on the stack under the deposit
   * confirmation, so finishing the deposit should dismiss the confirmation
   * and land back on the sheet.
   */
  PerpsAdjustMargin = 'perps-adjust-margin',
}

export interface ConfirmationParams {
  /** Initial editable fiat amount. */
  amount?: string;
  autoSelectFiatPayment?: boolean;
  launchedFrom?: ConfirmationLaunchSource;
  loader?: ConfirmationLoader;
  maxValueMode?: boolean;
  forceBottomSheet?: boolean;
  /** Lets a caller with no approval yet dismiss its loading sheet. */
  dismissibleLoader?: boolean;
  /** Minimum sheet height as a screen percentage (1-100). Forced sheets default to 60. */
  bottomSheetHeightPercentage?: number;
  payWithOption?: PayWithOption;
  /**
   * Set by callers that navigate from an already-presented modal stack, where
   * the confirmation arrives as a sheet rather than filling the window. The
   * navbar uses this to skip the top inset and show a drag handle.
   */
  sheetPresentation?: boolean;
  preferredPaymentToken?: {
    address: Hex;
    chainId: Hex;
  };
  /** Funding intent for this confirmation. Set by the Money add-funds sheet. */
  depositIntent?: MoneyAccountDepositIntent;
  /**
   * Exchange the Perps amount screen should open on. Set by a home balance
   * row so deposit and withdraw are already that venue.
   */
  perpsProvider?: PerpsProviderType;
}

/**
 * Route params accepted by the full-screen confirmation routes
 * (`Confirmations` / `NoHeaderConfirmations`). This is a superset of
 * {@link ConfirmationParams} because different entry points pass extra,
 * feature-specific fields: `showPerpsHeader` (Perps deposit+order flow renders a Perps header, read by
 * the Perps route's header options rather than the confirm component), and
 * `params` (legacy nested bag passed by some send flows).
 */
export interface FullScreenConfirmationParams extends ConfirmationParams {
  showPerpsHeader?: boolean;
  params?: ConfirmationParams;
}

const SignatureRequestedMetrics = () => {
  useTrackSignatureRequested();
  return null;
};

const ConfirmWrapped = ({
  styles,
  route,
}: {
  styles: ReturnType<typeof styleSheet>;
  route?: UnstakeConfirmationViewProps['route'];
}) => {
  const transaction = useTransactionMetadataRequest();
  const isScrollDisabled = useDisableScroll();

  return (
    <ConfirmationContextProvider>
      <ConfirmationFirstFrameProvider
        enabled={hasTransactionType(transaction, FIRST_FRAME_TRANSACTION_TYPES)}
        transactionId={transaction?.id}
      >
        <ConfirmationAssetPollingProvider>
          <ConfirmationAlerts>
            <ConfirmationAlertMetrics />
            <SignatureRequestedMetrics />
            <QRHardwareContextProvider>
              <Title />
              <ScrollView
                style={styles.scrollView}
                contentContainerStyle={styles.scrollViewContent}
                nestedScrollEnabled
                scrollEnabled={!isScrollDisabled}
              >
                <TouchableWithoutFeedback>
                  <>
                    <AlertBanner
                      ignoreTypes={TRANSACTION_TYPES_DISABLE_ALERT_BANNER}
                    />
                    <Info route={route} />
                  </>
                </TouchableWithoutFeedback>
              </ScrollView>
              <Footer />
              <MmPayDebugFloatingButton />
            </QRHardwareContextProvider>
          </ConfirmationAlerts>
        </ConfirmationAssetPollingProvider>
      </ConfirmationFirstFrameProvider>
    </ConfirmationContextProvider>
  );
};

interface ConfirmProps {
  route?: UnstakeConfirmationViewProps['route'];
  /** When true, disables SafeAreaView insets when confirmation is full screen. Defaults to false. */
  disableSafeArea?: boolean;
  /** Optional style applied to the full-screen confirmation container. */
  fullscreenStyle?: StyleProp<ViewStyle>;
}

export const Confirm = ({
  route,
  disableSafeArea = false,
  fullscreenStyle,
}: ConfirmProps) => {
  const { approvalRequest } = useApprovalRequest();
  const navigation = useNavigation<AppNavigationProp>();
  const { forceBottomSheet, dismissibleLoader } =
    useParams<ConfirmationParams>();

  useEffect(() => {
    if (!approvalRequest) {
      const options: NativeStackNavigationOptions = {
        gestureEnabled: Boolean(dismissibleLoader),
      };
      navigation.setOptions(options);
    }
  }, [approvalRequest, dismissibleLoader, navigation]);

  useEffect(() => {
    if (!approvalRequest) {
      const backHandlerSubscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => {
          if (dismissibleLoader) {
            navigation.goBack();
          }
          // Without an approval there is nothing for the shared reject hook to
          // cancel, so only explicitly dismissible loaders may leave here.
          return true;
        },
      );

      return () => {
        backHandlerSubscription.remove();
      };
    }
  }, [approvalRequest, dismissibleLoader, navigation]);

  // Forced sheets stay mounted while their approval request is loading.
  if (!approvalRequest && !forceBottomSheet) {
    return <Loader />;
  }

  return (
    <ConfirmInternal
      disableSafeArea={disableSafeArea}
      fullscreenStyle={fullscreenStyle}
      route={route}
    />
  );
};

function ConfirmInternal({
  route,
  disableSafeArea = false,
  fullscreenStyle,
}: ConfirmProps) {
  const { approvalRequest } = useApprovalRequest();
  const navigation = useNavigation<AppNavigationProp>();
  const { isFullScreenConfirmation } = useFullScreenConfirmation();
  const { forceBottomSheet, dismissibleLoader, bottomSheetHeightPercentage } =
    useParams<ConfirmationParams>();
  const { height: screenHeight } = useSafeAreaFrame();
  const {
    bottom: screenBottomPadding,
    left: screenLeftPadding,
    right: screenRightPadding,
    top: screenTopPadding,
  } = useSafeAreaInsets();
  const sheetHeightPercentage =
    bottomSheetHeightPercentage ??
    (forceBottomSheet ? DEFAULT_BOTTOM_SHEET_HEIGHT : undefined);
  const sheetMinHeight =
    sheetHeightPercentage === undefined
      ? undefined
      : Math.min(
          screenHeight - screenTopPadding,
          (screenHeight * Math.min(100, Math.max(1, sheetHeightPercentage))) /
            100,
        );
  const { onReject } = useConfirmReject();
  const { onFirstPaint } = useConfirmationLoadMetrics();
  const { styles } = useStyles(styleSheet, {
    isFullScreenConfirmation,
    disableSafeArea,
    expandToSheetHeight:
      !isFullScreenConfirmation && sheetMinHeight !== undefined,
  });

  useEffect(() => {
    if (!approvalRequest) {
      return;
    }

    const options: NativeStackNavigationOptions = {
      gestureEnabled: true,
      headerShown: Boolean(isFullScreenConfirmation),
    };

    navigation.setOptions(options);
  }, [approvalRequest, isFullScreenConfirmation, navigation]);

  // Pad with the window insets rather than a native `SafeAreaView`, which
  // measures its own position and so applies the bottom inset late while the
  // screen animates in, shifting the content up after the first frame.
  const safeAreaStyle = useMemo(
    () =>
      disableSafeArea
        ? undefined
        : {
            paddingBottom: screenBottomPadding,
            paddingLeft: screenLeftPadding,
            paddingRight: screenRightPadding,
          },
    [
      disableSafeArea,
      screenBottomPadding,
      screenLeftPadding,
      screenRightPadding,
    ],
  );

  // Show confirmation in a flat container if the confirmation is full screen
  if (isFullScreenConfirmation) {
    return (
      <View
        style={[styles.flatContainer, safeAreaStyle, fullscreenStyle]}
        testID={ConfirmationUIType.FLAT}
        onLayout={onFirstPaint}
      >
        <ConfirmWrapped styles={styles} route={route} />
      </View>
    );
  }

  return (
    <BottomSheet
      isInteractable={Boolean(approvalRequest ?? dismissibleLoader)}
      onClose={() => {
        if (approvalRequest) {
          return onReject();
        }
        if (dismissibleLoader) {
          navigation.goBack();
        }
        return undefined;
      }}
      testID={ConfirmationUIType.MODAL}
      // eslint-disable-next-line tailwindcss/no-custom-classname
      className={
        sheetMinHeight === undefined ? undefined : `min-h-[${sheetMinHeight}px]`
      }
    >
      {approvalRequest ? (
        <View
          testID={approvalRequest.type}
          style={styles.confirmContainer}
          onLayout={onFirstPaint}
        >
          <ConfirmWrapped styles={styles} route={route} />
        </View>
      ) : (
        <View style={styles.confirmContainer}>
          <Loader
            sheetContentMinHeight={
              sheetMinHeight === undefined
                ? undefined
                : Math.max(0, sheetMinHeight - screenBottomPadding - 16)
            }
          />
        </View>
      )}
    </BottomSheet>
  );
}

function Loader({
  sheetContentMinHeight,
}: { sheetContentMinHeight?: number } = {}) {
  const params = useParams<ConfirmationParams>();
  const { styles } = useStyles(styleSheet, {
    isFullScreenConfirmation: !params?.forceBottomSheet,
    expandToSheetHeight: Boolean(params?.forceBottomSheet),
  });
  const loader = params?.loader ?? ConfirmationLoader.Default;

  if (params?.forceBottomSheet) {
    if (
      loader === ConfirmationLoader.CustomAmount ||
      loader === ConfirmationLoader.AdvancedCustomAmount ||
      loader === ConfirmationLoader.PrefillCustomAmount
    ) {
      return (
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollViewContent,
            sheetContentMinHeight === undefined
              ? undefined
              : { minHeight: sheetContentMinHeight },
          ]}
          testID="confirm-loader-bottom-sheet"
        >
          {loader === ConfirmationLoader.PrefillCustomAmount ? (
            <PrefillCustomAmountInfoSkeleton />
          ) : loader === ConfirmationLoader.AdvancedCustomAmount ? (
            <Box paddingTop={4}>
              <AdvancedCustomAmountInfoSkeleton />
            </Box>
          ) : (
            <CustomAmountInfoSkeleton />
          )}
        </ScrollView>
      );
    }

    return (
      <Box
        className="grow items-center justify-center"
        testID="confirm-loader-bottom-sheet"
      >
        <Spinner />
      </Box>
    );
  }

  if (loader === ConfirmationLoader.CustomAmount) {
    return (
      <InfoLoader testId="confirm-loader-custom-amount" loader={loader}>
        <CustomAmountInfoSkeleton />
      </InfoLoader>
    );
  }

  if (loader === ConfirmationLoader.AdvancedCustomAmount) {
    return (
      <InfoLoader
        testId="confirm-loader-advanced-custom-amount"
        loader={loader}
      >
        <AdvancedCustomAmountInfoSkeleton />
      </InfoLoader>
    );
  }

  if (loader === ConfirmationLoader.PrefillCustomAmount) {
    return (
      <InfoLoader testId="confirm-loader-prefill-custom-amount" loader={loader}>
        <PrefillCustomAmountInfoSkeleton />
      </InfoLoader>
    );
  }

  if (loader === ConfirmationLoader.PredictClaim) {
    return (
      <InfoLoader testId="confirm-loader-predict-claim" loader={loader}>
        <PredictClaimInfoSkeleton />
      </InfoLoader>
    );
  }

  if (loader === ConfirmationLoader.Transfer) {
    return (
      <InfoLoader testId="confirm-loader-transfer" loader={loader}>
        <TransferInfoSkeleton />
      </InfoLoader>
    );
  }

  return (
    <View style={styles.spinnerContainer} testID="confirm-loader-default">
      <AnimatedSpinner size={SpinnerSize.MD} />
    </View>
  );
}

function InfoLoader({
  children,
  testId,
  loader,
}: {
  children: ReactNode;
  testId?: string;
  loader: ConfirmationLoader;
}) {
  const { styles } = useStyles(styleSheet, { isFullScreenConfirmation: true });

  return (
    <SafeAreaView
      edges={['right', 'bottom', 'left']}
      style={styles.flatContainer}
      testID={testId}
    >
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollViewContent}
      >
        {children}
      </ScrollView>
      {loader === ConfirmationLoader.Transfer && <FooterSkeleton />}
    </SafeAreaView>
  );
}

function useDisableScroll() {
  const transaction = useTransactionMetadataRequest();
  return hasTransactionType(transaction, TRANSACTION_TYPES_DISABLE_SCROLL);
}
