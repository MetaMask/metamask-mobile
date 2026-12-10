import React, { useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { ApprovalTypes } from '../../../core/RPCMethods/RPCMethodMiddleware';
import { getHost } from '../../../util/browser';
import useApprovalRequest from '../../Views/confirmations/hooks/useApprovalRequest';
import {
  isExternalAppOrigin,
  isExternalAppRequestSource,
} from '../../Views/confirmations/utils/origin';
import ApprovalModal from '../ApprovalModal';
import { WalletScanQRCodeApprovalSelectorsIDs } from './WalletScanQRCodeApproval.testIds';

/**
 * Asks the user before a site opens the camera with `wallet_scanQRCode`.
 */
const WalletScanQRCodeApproval = () => {
  const { approvalRequest, pageMeta, onConfirm, onReject } =
    useApprovalRequest();

  const handleConfirm = useCallback(() => {
    void onConfirm();
  }, [onConfirm]);

  const handleCancel = useCallback(() => {
    onReject();
  }, [onReject]);

  if (approvalRequest?.type !== ApprovalTypes.WALLET_SCAN_QR_CODE) {
    return null;
  }

  // Same policy as the confirmation "Request from" rows: remote transports
  // self-report their identity, so it is not shown.
  const isExternalApp =
    isExternalAppOrigin(approvalRequest.origin) ||
    isExternalAppRequestSource(pageMeta?.analytics?.request_source);
  const requester = isExternalApp
    ? strings('confirm.label.external_app')
    : getHost(approvalRequest.origin);

  return (
    <ApprovalModal isVisible onCancel={handleCancel}>
      <Box
        className="rounded-t-3xl bg-default px-4 pt-6"
        testID={WalletScanQRCodeApprovalSelectorsIDs.CONTAINER}
      >
        <SafeAreaView edges={['bottom']}>
          <Text
            variant={TextVariant.HeadingMd}
            className="text-center"
            accessibilityRole="header"
          >
            {strings('qr_scanner.consent_title')}
          </Text>
          <Box className="mt-4 flex-row items-center justify-between gap-4 rounded-xl bg-section px-4 py-3">
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {strings('confirm.label.request_from')}
            </Text>
            {/* Truncate from the start so the registrable domain stays visible. */}
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              numberOfLines={1}
              ellipsizeMode="head"
              className="shrink text-right"
              testID={WalletScanQRCodeApprovalSelectorsIDs.REQUESTER}
            >
              {requester}
            </Text>
          </Box>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="mt-4 text-center"
          >
            {strings('qr_scanner.consent_description')}
          </Text>
          <Box className="mt-6 flex-row gap-4 pb-4">
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Lg}
              className="flex-1"
              onPress={handleCancel}
              testID={WalletScanQRCodeApprovalSelectorsIDs.CANCEL_BUTTON}
            >
              {strings('qr_scanner.cancel')}
            </Button>
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              className="flex-1"
              onPress={handleConfirm}
              testID={WalletScanQRCodeApprovalSelectorsIDs.CONTINUE_BUTTON}
            >
              {strings('qr_scanner.continue')}
            </Button>
          </Box>
        </SafeAreaView>
      </Box>
    </ApprovalModal>
  );
};

export default WalletScanQRCodeApproval;
