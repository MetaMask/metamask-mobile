import React, { useCallback, useRef, useEffect, useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import Engine from '../../../core/Engine';
import QRSigningDetails from './QRSigningDetails';
import BottomSheet, {
  BottomSheetRef,
} from '../../../component-library/components/BottomSheets/BottomSheet';
import {
  createNavigationDetails,
  useParams,
} from '../../../util/navigation/navUtils';
import Routes from '../../../constants/navigation/Routes';
import { useAppThemeFromContext, mockTheme } from '../../../util/theme';
import { useSelector } from 'react-redux';
import { selectSelectedInternalAccount } from '../../../selectors/accountsController';
import { RootState } from '../../../reducers';
import {
  type FeeMarketEIP1559Values,
  type GasPriceValue,
} from '@metamask/transaction-controller';
import { speedUpTransaction as speedUpTx } from '../../../util/transaction-controller';
import { toast } from '@metamask/design-system-react-native';
import { getTransactionUpdateErrorToastOptions } from '../../../util/confirmation/transactions';
import { runWhenSheetCloses } from '../../../util/navigation/runWhenSheetCloses';

export const QRSignMode = {
  SpeedUp: 'speedup',
  Cancel: 'cancel',
} as const;

export type QRSignMode = (typeof QRSignMode)[keyof typeof QRSignMode];

export interface QRSigningTransactionModalParams {
  onConfirmationComplete: (confirmed: boolean) => void;
  transactionId: string;
  deviceId?: string;
  signMode?: QRSignMode;
  gasValues?: GasPriceValue | FeeMarketEIP1559Values;
}

export const createQRSigningTransactionModalNavDetails =
  createNavigationDetails<QRSigningTransactionModalParams>(
    Routes.QR_SIGNING_TRANSACTION_MODAL,
  );

const QRSigningTransactionModal = () => {
  const sheetRef = useRef<BottomSheetRef>(null);
  const sheetClosedRef = useRef(false);
  const pendingFailureToastRef = useRef<(() => void) | undefined>(undefined);
  const failureToastShownRef = useRef(false);
  const { colors } = useAppThemeFromContext() || mockTheme;
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { ApprovalController } = Engine.context as any;

  const [signingStarted, setSigningStarted] = useState(false);

  const { transactionId, onConfirmationComplete, signMode, gasValues } =
    useParams<QRSigningTransactionModalParams>();

  const pendingScanRequest = useSelector(
    (state: RootState) => state.qrKeyringScanner.pendingScanRequest,
  );
  const selectedAccount = useSelector(selectSelectedInternalAccount);

  const publishFailureToast = useCallback((showToast?: () => void) => {
    if (!showToast || failureToastShownRef.current) {
      return;
    }
    failureToastShownRef.current = true;
    showToast();
  }, []);

  const handleSheetClosed = useCallback(() => {
    sheetClosedRef.current = true;
    const pendingToast = pendingFailureToastRef.current;
    pendingFailureToastRef.current = undefined;
    publishFailureToast(pendingToast);
  }, [publishFailureToast]);

  const dismissModal = useCallback((afterClose?: () => void) => {
    runWhenSheetCloses(sheetRef.current?.onCloseBottomSheet, afterClose);
  }, []);

  const onRejection = useCallback(() => {
    onConfirmationComplete(false);
    dismissModal();
  }, [onConfirmationComplete, dismissModal]);

  useEffect(() => {
    if (signingStarted) return;

    const startSigning = async () => {
      setSigningStarted(true);
      try {
        if (signMode === QRSignMode.SpeedUp) {
          await speedUpTx(transactionId, gasValues);
        } else if (signMode === QRSignMode.Cancel) {
          await Engine.context.TransactionController.stopTransaction(
            transactionId,
            gasValues,
          );
        } else {
          await ApprovalController.acceptRequest(transactionId, undefined, {
            waitForResult: true,
          });
        }
        onConfirmationComplete(true);
        dismissModal();
      } catch (error) {
        onConfirmationComplete(false);
        const showFailureToast =
          signMode === QRSignMode.SpeedUp || signMode === QRSignMode.Cancel
            ? () => {
                toast(getTransactionUpdateErrorToastOptions(error));
              }
            : undefined;

        if (!showFailureToast) {
          dismissModal();
          return;
        }

        // `onClose` is the sheet close completion. It publishes a toast that
        // was waiting, and a failure that settles after that completion
        // toasts from the closed state.
        if (sheetClosedRef.current || !sheetRef.current?.onCloseBottomSheet) {
          sheetClosedRef.current = true;
          publishFailureToast(showFailureToast);
          return;
        }

        pendingFailureToastRef.current = showFailureToast;
        dismissModal();
      }
    };

    startSigning();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactionId, signingStarted]);

  const styles = StyleSheet.create({
    contentWrapper: {
      paddingTop: 24,
      paddingHorizontal: 16,
      paddingBottom: 16,
      height: 600,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      minHeight: 200,
    },
  });

  return (
    <BottomSheet ref={sheetRef} onClose={handleSheetClosed}>
      <View style={styles.contentWrapper}>
        {!pendingScanRequest ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary.default} />
          </View>
        ) : (
          <QRSigningDetails
            pendingScanRequest={pendingScanRequest}
            showCancelButton
            tighten
            showHint
            shouldStartAnimated
            successCallback={() => {
              // Signing completion is handled by the useEffect
            }}
            cancelCallback={onRejection}
            failureCallback={onRejection}
            fromAddress={selectedAccount?.address ?? ''}
          />
        )}
      </View>
    </BottomSheet>
  );
};

export default React.memo(QRSigningTransactionModal);
