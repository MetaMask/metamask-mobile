import React, { useCallback, useEffect, useRef } from 'react';
import useApprovalRequest from '../../Views/confirmations/hooks/useApprovalRequest';
import { ApprovalTypes } from '../../../core/RPCMethods/RPCMethodMiddleware';
import NotificationManager from '../../../core/NotificationManager';
import ApprovalModal from '../ApprovalModal';
import AccountApproval from '../../UI/AccountApproval';

interface WalletConnectApprovalNotification {
  status: string;
  duration: number;
  title: string;
  description: string;
}

export interface ConnectApprovalProps {
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  navigation: any;
}

const ConnectApproval = (props: ConnectApprovalProps) => {
  const { approvalRequest, pageMeta, onConfirm, onReject } =
    useApprovalRequest();
  const pendingNotificationRef =
    useRef<WalletConnectApprovalNotification | null>(null);

  useEffect(
    () => () => {
      pendingNotificationRef.current = null;
    },
    [],
  );

  const scheduleWalletConnectNotification = useCallback(
    (notification: WalletConnectApprovalNotification) => {
      pendingNotificationRef.current = notification;
    },
    [],
  );

  const handleApprovalModalHide = useCallback(() => {
    const notification = pendingNotificationRef.current;
    if (notification) {
      pendingNotificationRef.current = null;
      NotificationManager.showSimpleNotification(notification);
    }
  }, []);

  return (
    <ApprovalModal
      isVisible={approvalRequest?.type === ApprovalTypes.CONNECT_ACCOUNTS}
      onCancel={onReject}
      onModalHide={handleApprovalModalHide}
    >
      <AccountApproval
        onCancel={onReject}
        onConfirm={onConfirm}
        navigation={props.navigation}
        currentPageInformation={pageMeta}
        onScheduleWalletConnectNotification={scheduleWalletConnectNotification}
      />
    </ApprovalModal>
  );
};

export default ConnectApproval;
