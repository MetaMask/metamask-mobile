import { ApprovalType } from '@metamask/controller-utils';
import {
  TransactionStatus,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { useNavigation } from '@react-navigation/native';
import { useCallback, useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';
import { useSelector } from 'react-redux';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import type { RootState } from '../../../../../reducers';
import { selectTransactionMetadataById } from '../../../../../selectors/transactionController';
import Logger from '../../../../../util/Logger';
import Device from '../../../../../util/device';
import { ensureError } from '../../../../../util/errorUtils';
import { useParams } from '../../../../../util/navigation/navUtils';
import type { ConfirmationParams } from '../../components/confirm/confirm-component';
import { PAY_TRANSACTION_TYPES } from '../../constants/confirmations';
import { useConfirmationContext } from '../../context/confirmation-context';
import useApprovalRequest from '../useApprovalRequest';
import { useConfirmReject } from '../useConfirmReject';
import { useFullScreenConfirmation } from './useFullScreenConfirmation';

const useClearConfirmationOnBackSwipe = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { isFullScreenConfirmation } = useFullScreenConfirmation();
  const { forceBottomSheet } = useParams<ConfirmationParams>();
  const { approvalRequest } = useApprovalRequest();
  const { onReject } = useConfirmReject();
  const { isConfirmationSubmittingRef, mmPayRequestInProgressNavHandler } =
    useConfirmationContext();
  const approvalId = approvalRequest?.id;
  const isTransactionApproval =
    approvalRequest?.type === ApprovalType.Transaction;
  const transactionMetadata = useSelector((state: RootState) =>
    isTransactionApproval && approvalId
      ? selectTransactionMetadataById(state, approvalId)
      : undefined,
  );
  const isUnapprovedPayTransaction =
    transactionMetadata?.status === TransactionStatus.unapproved &&
    hasTransactionType(transactionMetadata, PAY_TRANSACTION_TYPES);
  const shouldRejectOnUnmount =
    isUnapprovedPayTransaction &&
    (isFullScreenConfirmation || Boolean(forceBottomSheet));
  const hasRejectedRef = useRef(false);
  const latestApprovalIdRef = useRef(approvalId);
  const onRejectRef = useRef(onReject);
  const shouldRejectOnUnmountRef = useRef(shouldRejectOnUnmount);

  useEffect(() => {
    if (latestApprovalIdRef.current !== approvalId) {
      hasRejectedRef.current = false;
    }
    latestApprovalIdRef.current = approvalId;
  }, [approvalId]);

  useEffect(() => {
    onRejectRef.current = onReject;
  }, [onReject]);

  useEffect(() => {
    shouldRejectOnUnmountRef.current = shouldRejectOnUnmount;
  }, [shouldRejectOnUnmount]);

  const rejectConfirmation = useCallback(
    (skipNavigation = false) => {
      if (hasRejectedRef.current || isConfirmationSubmittingRef.current) {
        return;
      }

      hasRejectedRef.current = true;
      onReject(undefined, skipNavigation)?.catch((error) => {
        Logger.error(
          ensureError(error, '[Confirmation] Back press'),
          '[Confirmation] Failed to reject confirmation on back press',
        );
      });
    },
    [isConfirmationSubmittingRef, onReject],
  );

  useEffect(() => {
    if (!isFullScreenConfirmation) {
      return;
    }

    const unsubscribe = navigation.addListener('beforeRemove', (e) => {
      if (mmPayRequestInProgressNavHandler.current) {
        e.preventDefault();
        mmPayRequestInProgressNavHandler.current();
        return;
      }
      rejectConfirmation(true);
    });

    return () => unsubscribe?.();
  }, [
    mmPayRequestInProgressNavHandler,
    isFullScreenConfirmation,
    navigation,
    rejectConfirmation,
  ]);

  useEffect(() => {
    if (isFullScreenConfirmation && Device.isAndroid()) {
      const backHandlerSubscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => {
          if (!navigation.isFocused()) {
            return false;
          }

          if (!mmPayRequestInProgressNavHandler.current) {
            rejectConfirmation();
          }
          return true;
        },
      );

      return () => {
        backHandlerSubscription.remove();
      };
    }
  }, [
    mmPayRequestInProgressNavHandler,
    isFullScreenConfirmation,
    navigation,
    rejectConfirmation,
  ]);

  useEffect(
    () => () => {
      if (
        !shouldRejectOnUnmountRef.current ||
        !latestApprovalIdRef.current ||
        hasRejectedRef.current ||
        isConfirmationSubmittingRef.current
      ) {
        return;
      }

      hasRejectedRef.current = true;
      onRejectRef.current(undefined, true)?.catch((error) => {
        Logger.error(
          ensureError(error, '[Confirmation] Unmount'),
          '[Confirmation] Failed to reject confirmation on unmount',
        );
      });
    },
    [isConfirmationSubmittingRef],
  );

  return rejectConfirmation;
};

export default useClearConfirmationOnBackSwipe;
